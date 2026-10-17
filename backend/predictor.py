import sys
import json
import math
from datetime import datetime

# Edge Case 14: Retraining cadence defined per AI Estimation Engine spec (Weekly = 7 days)
RETRAINING_CADENCE_DAYS = 7

def normalize_priority(value):
    if isinstance(value, str):
        named = {"critical": 1, "high": 2, "medium": 3, "low": 4}
        if value.strip().lower() in named:
            return named[value.strip().lower()]
    try:
        return int(value)
    except (TypeError, ValueError):
        return 3

def calculate_median(values):
    if not values:
        return 0.0
    sorted_vals = sorted([float(v) for v in values if v is not None])
    if not sorted_vals:
        return 0.0
    n = len(sorted_vals)
    mid = n // 2
    if n % 2 != 0:
        return sorted_vals[mid]
    return (sorted_vals[mid - 1] + sorted_vals[mid]) / 2.0

def cap_outliers(values, max_multiplier=2.5):
    """
    Edge Case 15: Outlier capping (Winsorization) to prevent one 200h crisis task
    from disproportionately swinging future estimates.
    """
    if not values or len(values) <= 2:
        return values
    med = calculate_median(values)
    if med <= 0:
        return values
    cap_val = med * max_multiplier
    return [min(float(v), cap_val) for v in values]

capOutliers = cap_outliers

def predict_eta():
    try:
        # Read JSON string from stdin
        input_data = json.loads(sys.stdin.read())
    except Exception as e:
        print(json.dumps({
            "predictedHours": 20.0,
            "confidence": 50,
            "basedOn": 0,
            "status": "insufficient_data",
            "adjustmentReason": f"Error parsing input data: {str(e)}"
        }))
        return

    task = input_data.get("task", {})
    history = input_data.get("history", [])
    users = input_data.get("users", [])

    task_type = task.get("taskType") or task.get("task_type") or "Backend"
    complexity = task.get("complexity", "Medium")
    priority = normalize_priority(task.get("priority", 3))
    assignee_id = task.get("assigneeId") or task.get("assignee_id")
    task_manual_est = float(task.get("estimatedHours") or task.get("estimated_hours") or 0.0)

    # Baseline estimations
    baseline_estimates = {"Low": 8.0, "Medium": 20.0, "High": 50.0}
    baseline = baseline_estimates.get(complexity, 20.0)
    if task_manual_est > 0:
        baseline = task_manual_est

    # Edge Case 2: Brand new task category never completed by anyone
    tasks_of_type = [h for h in history if (h.get("taskType") == task_type or h.get("task_type") == task_type)]
    if not history or not tasks_of_type:
        print(json.dumps({
            "predictedHours": baseline,
            "confidence": 40,
            "basedOn": 0,
            "status": "insufficient_data",
            "confidenceLabel": "insufficient data — first time estimate",
            "adjustmentReason": "insufficient data — first time estimate"
        }))
        return

    now = datetime.now()
    scored_tasks = []

    for item in history:
        similarity_score = 0
        if item.get("taskType") == task_type or item.get("task_type") == task_type:
            similarity_score += 40
        if item.get("complexity") == complexity:
            similarity_score += 30
        if normalize_priority(item.get("priority", 3)) == priority:
            similarity_score += 10
        if assignee_id and (item.get("assigneeId") == assignee_id or item.get("assignee_id") == assignee_id):
            similarity_score += 20

        # Calculate age in days for exponential recency decay
        completed_at_str = item.get("completedAt") or item.get("completed_at")
        recency_weight = 1.0
        if completed_at_str:
            try:
                # ISO date parsing
                completed_at = datetime.fromisoformat(completed_at_str.replace("Z", "+00:00"))
                age_days = (now - completed_at.replace(tzinfo=None)).days
                recency_weight = math.exp(-max(0, age_days) / 60.0) # 60-day half-life decay
            except Exception:
                pass

        weight = similarity_score * recency_weight
        scored_tasks.append({
            "item": item,
            "similarity": similarity_score,
            "weight": weight
        })

    # Filter matches with similarity >= 40 (must match task type or complexity)
    matches = [x for x in scored_tasks if x["similarity"] >= 40]
    matches = sorted(matches, key=lambda x: x["weight"], reverse=True)[:8]

    # Edge Case 1: Candidate has ZERO completed tasks of this task_type
    candidate_type_tasks = [
        h for h in history
        if (h.get("assigneeId") == assignee_id or h.get("assignee_id") == assignee_id)
        and (h.get("taskType") == task_type or h.get("task_type") == task_type)
        and (h.get("status") == "Completed" or float(h.get("loggedHours") or h.get("logged_hours") or 0.0) > 0)
    ]
    is_candidate_first_time = (assignee_id is not None) and (len(candidate_type_tasks) == 0)

    # If candidate has zero tasks of this type, fall back to team-wide tasks of this task_type
    if is_candidate_first_time:
        team_type_matches = [x for x in scored_tasks if (x["item"].get("taskType") == task_type or x["item"].get("task_type") == task_type)]
        if team_type_matches:
            matches = sorted(team_type_matches, key=lambda x: x["weight"], reverse=True)[:8]

    predicted_hours = baseline
    confidence = 60
    based_on = len(matches)
    adjustment_reason = f"Using default baseline estimate for a {complexity}-complexity task."
    status = "confident"
    confidence_label = "confident"

    if matches:
        # Edge Case 15: Outlier handling
        raw_hours = [float(m["item"].get("loggedHours") or m["item"].get("logged_hours") or m["item"].get("estimatedHours") or m["item"].get("estimated_hours") or 0.0) for m in matches]
        capped_hours = cap_outliers(raw_hours, 2.5)

        weighted_hours_sum = 0.0
        total_weight = 0.0

        for idx, m in enumerate(matches):
            logged = capped_hours[idx]
            weighted_hours_sum += logged * m["weight"]
            total_weight += m["weight"]

        if total_weight > 0:
            predicted_hours = round(weighted_hours_sum / total_weight, 1)

        confidence = min(95, 60 + (len(matches) * 4) + int(matches[0]["similarity"] / 4))

        if is_candidate_first_time:
            confidence = min(confidence, 45)
            confidence_label = "low confidence"
            status = "low_confidence"

        # Determine average historical estimate of these matches to explain scaling ratio
        avg_hist_est = sum(float(m["item"].get("estimatedHours") or m["item"].get("estimated_hours") or 1.0) for m in matches) / len(matches)
        ratio = predicted_hours / avg_hist_est if avg_hist_est > 0 else 1.0

        user_name = "Unassigned"
        if assignee_id:
            user = next((u for u in users if u.get("id") == assignee_id), None)
            if user:
                user_name = user.get("name", "developer")

        user_str = f" when assigned to {user_name}" if assignee_id else ""

        if is_candidate_first_time:
            adjustment_reason = f"Candidate has 0 completed {task_type} tasks; prediction falls back to team-wide average with low confidence."
        elif ratio > 1.15:
            pct = int((ratio - 1.0) * 100)
            adjustment_reason = f"Python ML Engine adjusted estimate upwards by {pct}% because similar {task_type} tasks{user_str} historically show scope overruns."
        elif ratio < 0.85:
            pct = int((1.0 - ratio) * 100)
            adjustment_reason = f"Python ML Engine adjusted estimate downwards by {pct}% because similar {task_type} tasks{user_str} historically finish ahead of schedule."
        else:
            adjustment_reason = f"Estimate verified by Python ML Engine matching {len(matches)} similar completed {task_type} tasks."

    # Edge Case 16: Sanity-check floor: any prediction returning <= 0 must be rejected
    if predicted_hours <= 0:
        predicted_hours = baseline if baseline > 0 else 8.0
        confidence = 35
        status = "insufficient_data"
        confidence_label = "insufficient data — first time estimate"
        adjustment_reason = "insufficient data — first time estimate"

    print(json.dumps({
        "predictedHours": predicted_hours,
        "confidence": confidence,
        "basedOn": based_on,
        "status": status,
        "confidenceLabel": confidence_label,
        "isLowConfidence": is_candidate_first_time,
        "isInsufficientData": status == "insufficient_data",
        "adjustmentReason": adjustment_reason,
        "retrainingCadenceDays": RETRAINING_CADENCE_DAYS
    }))


if __name__ == "__main__":
    predict_eta()
