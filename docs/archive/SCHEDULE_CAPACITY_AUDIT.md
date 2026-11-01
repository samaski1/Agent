# Schedule & Capacity audit — 8 October 2026

| Component | Verification |
| --- | --- |
| Refresh and workspace selection | Reload control, unavailable workspace state, stale workspace save guard and refresh error handling |
| Project commitments | Current target, baseline, forecast finish and variance calculation |
| Baseline capture | Approval context, persistent task commitments, single capture and Manager/PMO permission |
| Seven-day capacity | Shared capacity within the workspace, weekday distribution, leave, zero availability and fractional hours |
| Capacity editor | Persisted hours and leave, invalid input rejection, active membership and atomic audit rollback |
| Task forecasts | Recorded effort, absent estimates, weekends, dependencies, invalid legacy dates, paused/blocked work and finite horizon |
| Task plan editor | Persisted planned start, remaining hours and current deadline; original baseline retained |
| Milestones | Creation, review, linked project tasks, completion evidence and rejection of unfinished/cancelled work |
| Save controls | Duplicate submit prevention, editor retained on failed save and confirmed-save versus refresh-failure feedback |
| Read-only access | Leadership has no edit controls; contributor and leadership writes are rejected by the server |

## Fixes

- Missing effort no longer means an immediate finish date; unknown effort is displayed explicitly.
- Invalid legacy start dates produce a warning instead of breaking the forecast.
- Paused tasks require an expected resume date. Closed projects consume no future capacity.
- Unfinished prerequisites reserve their finish day; dependent work starts on the next working day.
- Missing prerequisite records are retained as forecast blockers.
- Capacity editing accepts half-hour increments and rejects blank/null/invalid requests.
- Successful baseline capture clears the selected project; captured projects cannot be captured again.
- Milestone acceptance requires completed linked deliverables, rather than treating cancelled work as completed.
- Saves retain useful errors, prevent duplicate requests and guard against workspace changes.
- Add Milestone brings its editor into view and focuses the title field. A single available project is preselected; an empty workspace explains that a project is required.

## Verification and limits

Automated calculation and API tests use disposable SQLite; they do not write to the organization's database. Frontend tests render the components and exercise their event handlers with isolated state/API fixtures. Lint and the production build are also checked. These checks do not constitute a full interactive browser acceptance test.

Verified: 51 Schedule & Capacity assertions, 23 frontend control assertions, 72 existing PMO integration assertions, lint and build passed. Read-only checks of all eight active Supabase workspace planning endpoints returned HTTP 200 with finite capacity figures. The updated backend is running on port 5099 and the frontend planning route on localhost:5173 returns HTTP 200.

The current planning view includes only the selected workspace's tasks. It does not reserve capacity for the same person's assignments in other workspaces. Capacity settings themselves are global per user, so editing them changes that person's capacity in all workspaces. Holidays must be recorded as unavailable dates. Forecasts are conditional planning estimates, based on recorded inputs and a finite 730-day horizon.
