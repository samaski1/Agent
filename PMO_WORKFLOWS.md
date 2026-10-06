# PMO operating workflows

This implementation adds the operating core for delivery governance and routine follow-up. Login, SSO, and Microsoft Graph subscriptions remain deferred. Monitoring uses records saved in this application and sends in-app notifications.

## Daily operation

1. Select a workspace and create projects and assigned tasks.
2. Open **Schedule & Capacity**. Record remaining effort, working capacity, leave dates, prerequisite links, and delivery milestones.
3. Capture the initial agreed baseline with approval context. Original project, task and milestone dates are retained.
4. Open **PMO Actions**. Review exceptions, their owners, source evidence and response histories. Respond with a plan or postpone a follow-up with a reason.
5. Maintain the **RAID Register**. Validate assumptions with evidence, record mitigation and review dates, and close issues with resolution evidence.
6. Use **Change Control** for proposed project end-date or budget changes after baseline capture. Record the impact and decision rationale.
7. Use **Reports** or **Board Deck** to create, review, sign off and export a saved status snapshot.

## Automated follow-up

The backend scans active workspaces every minute by default, even when no browser is open. It must remain running.

Conditions checked:

- Unassigned tasks, overdue tasks, blocked tasks and missing progress updates.
- Approaching or overdue milestones.
- Risks with missing owners or mitigation, overdue reviews, or a high score without a review date.
- Open issues, assumptions awaiting validation, and pending change decisions.

Each action has a stable fingerprint, source record, owner, severity, next action, first-detected time, next follow-up, response history and resolution evidence. Repeated scans reuse the action. Reminder and escalation notifications use stable IDs to prevent duplicates. When the condition clears, the action and its related automatic escalation close. If it recurs, a new action generation retains the earlier history.

Default workspace policy:

| Setting | Default |
| --- | --- |
| Reminder interval | 24 hours |
| Escalation interval | 48 hours from detection |
| Missing update threshold | 3 days |
| Milestone lead time | 7 days |
| Timezone | Asia/Kolkata |

Managers and PMO can change the policy in the inbox. Responses defer follow-up for 24 hours; postponements are limited to 1–168 hours by the API. A response does not close the source condition. Explicit deferral postpones escalation until the next follow-up is due. Escalation timing is otherwise independent of reminder timing.

Startup settings:

```env
PMO_AUTOMATION_ENABLED=true
PMO_SCAN_INTERVAL_MS=60000
```

Pausing a workspace policy stops automated scans and weekly drafts for that workspace. Test mode disables automatic timer startup.

## Planning and milestone acceptance

- Forecasts allocate remaining effort against shared weekday capacity, prerequisite work and recorded unavailable dates.
- Capacity is a person-level setting. Each workspace forecast allocates that workspace's work only; simultaneous work in other workspaces is not included in the allocation.
- Working capacity is spread over five weekdays. Enter holidays as unavailable dates.
- Cycles, missing prerequisites, missing owners/capacity and exhausted planning horizons produce missing forecasts with an explanation.
- Blocked work needs a recorded expected unblock/start date. Its forecast explicitly assumes the blocker clears by that date.
- Completed work without a completion timestamp has no fabricated actual finish date.
- Milestone acceptance requires evidence and all linked tasks to be complete. Updating a current milestone date preserves its original baseline.

Task completion from the board, progress update, daily plan or AI uses one transactional service. It writes completion time, 100% progress, zero remaining effort, actual effort history, manager notifications and audit evidence. Retrying an already-completed task does not create another history record. Unrecorded actual effort is not invented.

## Change decisions and reporting

Current approval thresholds, applied to the absolute budget adjustment:

| Change impact | Minimum authority |
| --- | --- |
| Up to ₹5 lakh | Manager |
| Above ₹5 lakh, up to ₹25 lakh | PMO |
| Above ₹25 lakh | Leadership |

Approval/rejection requires a rationale. Approval applies budget and proposed project end date atomically; the original baseline remains unchanged. A request can be decided once. Generic edits cannot approve requests or edit decided records.

The first scan in each calendar week saves a draft snapshot. Additional manual snapshots can be created at any time. Snapshots retain their generation time and do not change with live records. Comparisons use an earlier reporting period. Sign-off is immutable and records the reviewer, time and note.

Status packs include recorded delivery, baseline variance, task completion, milestones, open risks, decisions and follow-up source evidence. Export Markdown, source JSON, or print/save PDF. Financial display respects the existing financial feature flag; exported source JSON retains recorded financial data. Budget allocation spend is the canonical report input and is synchronized with project spend.

## Integration and release boundaries

- Collaboration shows saved workspace updates; it does not ingest simulated Teams messages or mutate tasks on timers.
- Meetings are workspace records. They are not booked in Microsoft calendars, and no join links or successful synchronization are fabricated.
- AI writes await the API result. Failed writes stop the tool and remain failures in execution logs and offline summaries.
- Estimate agreement uses recorded estimated/actual effort. Forecast accuracy is unmeasured until saved dated predictions can be matched against actual outcomes; there is no automatic model retraining.
- Workspace/role checks use the existing authenticated user identity. The existing login and header fallback are unchanged. Secure organization authentication and deployment approval remain part of the deferred production rollout.
- New tables and columns use the existing server schema synchronization. Verify them in the intended deployment database before rollout; isolated tests below do not verify PostgreSQL deployment or Microsoft services.

## Verification and isolated preview

From the repository root:

```sh
npm run test:pmo --prefix backend
npm run test:pmo --prefix frontend
npm run test:permissions --prefix frontend
npm run build --prefix frontend
```

The backend suite forces test mode and in-memory SQLite. Its restart check uses a temporary SQLite file and separate processes. It never imports the normal server bootstrap or connects to the organization's database. Do not substitute legacy development-mode QA scripts for this isolated suite.

For a disposable UI preview, build the frontend, then run:

```sh
npm run preview:pmo --prefix backend
```

Open `http://127.0.0.1:5099/_preview`. The preview contains synthetic fixtures in memory, creates a preview session on that local origin, and resets when stopped. It is a test harness, not a deployment server.
