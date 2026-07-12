import sys
import json
import math
from datetime import datetime

def predict_eta():
    try:
        # Read JSON string from stdin
        input_data = json.loads(sys.stdin.read())
    except Exception as e:
        print(json.dumps({
            "predictedHours": 20.0,
            "confidence": 50,
            "basedOn": 0,
            "adjustmentReason": f"Error parsing input data: {str(e)}"
        }))
        return

    task = input_data.get("task", {})
    history = input_data.get("history", [])
    users = input_data.get("users", [])

    task_type = task.get("taskType", "Backend")
    complexity = task.get("complexity", "Medium")
    priority = int(task.get("priority", 3))
    assignee_id = task.get("assigneeId")

    # Baseline estimations
    baseline_estimates = {"Low": 8.0, "Medium": 20.0, "High": 50.0}
    baseline = baseline_estimates.get(complexity, 20.0)

    if not history:
        print(json.dumps({
            "predictedHours": baseline,
            "confidence": 60,
            "basedOn": 0,
            "adjustmentReason": f"Using default baseline estimate for a {complexity}-complexity task."
        }))
        return

    now = datetime.now()
    scored_tasks = []

    for item in history:
        similarity_score = 0
        if item.get("taskType") == task_type:
            similarity_score += 40
        if item.get("complexity") == complexity:
            similarity_score += 30
        if int(item.get("priority", 3)) == priority:
            similarity_score += 10
        if assignee_id and item.get("assigneeId") == assignee_id:
            similarity_score += 20

        # Calculate age in days for exponential recency decay
        completed_at_str = item.get("completedAt")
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

    predicted_hours = baseline
    confidence = 60
    based_on = len(matches)
    adjustment_reason = f"Using default baseline estimate for a {complexity}-complexity task."

    if matches:
        weighted_hours_sum = 0.0
        total_weight = 0.0

        for m in matches:
            logged = float(m["item"].get("loggedHours") or m["item"].get("estimatedHours") or 0.0)
            weighted_hours_sum += logged * m["weight"]
            total_weight += m["weight"]

        if total_weight > 0:
            predicted_hours = round(weighted_hours_sum / total_weight, 1)

        confidence = min(95, 60 + (len(matches) * 4) + int(matches[0]["similarity"] / 4))

        # Determine average historical estimate of these matches to explain the scaling ratio
        avg_hist_est = sum(float(m["item"].get("estimatedHours") or 1.0) for m in matches) / len(matches)
        ratio = predicted_hours / avg_hist_est if avg_hist_est > 0 else 1.0

        user_name = "Unassigned"
        if assignee_id:
            user = next((u for u in users if u.get("id") == assignee_id), None)
            if user:
                user_name = user.get("name", "developer")

        user_str = f" when assigned to {user_name}" if assignee_id else ""

        # Construct analytical python-based explanation
        if ratio > 1.15:
            pct = int((ratio - 1.0) * 100)
            adjustment_reason = f"Python ML Engine adjusted estimate upwards by {pct}% because similar {task_type} tasks{user_str} historically show scope overruns."
        elif ratio < 0.85:
            pct = int((1.0 - ratio) * 100)
            adjustment_reason = f"Python ML Engine adjusted estimate downwards by {pct}% because similar {task_type} tasks{user_str} historically finish ahead of schedule."
        else:
            adjustment_reason = f"Estimate verified by Python ML Engine matching {len(matches)} similar completed {task_type} tasks."

    print(json.dumps({
        "predictedHours": predicted_hours,
        "confidence": confidence,
        "basedOn": based_on,
        "adjustmentReason": adjustment_reason
    }))

if __name__ == "__main__":
    predict_eta()
