# Architecture Decisions: Account Approval for Microsoft Sign-In

## 1. Single Approver Hardware-Level Invariant
- **Decision**: Exactly one active PMO user may hold `is_access_approver = true` across the entire database.
- **Mechanism**: Enforced at the database level using a PostgreSQL partial unique index:
  ```sql
  CREATE UNIQUE INDEX users_single_access_approver_uidx ON users (is_access_approver) WHERE is_access_approver = true;
  ```
- **Rationale**: An application-level check leaves a race window if two admins or scripts attempt to set approvers concurrently. The partial unique index guarantees that zero or one approver can exist at any given instant.
- **Replacement Atomicity**: Reassigning an approver (`npm run set-access-approver --email <new> --replace`) clears the old approver flag and sets the new flag inside a single transaction.

## 2. 404 Route Cloaking for Non-Approvers
- **Decision**: When a non-approver (or anyone if no approver is set) accesses `/api/account-requests` or `/admin/account-requests`, the system returns HTTP 404 with standard `{ "error": "Not found" }` identical to an unknown route.
- **Rationale**: Returning 401 or 403 leaks the existence of the administrative endpoint and confirms to unauthorized actors that the route is valid. 404 cloaking prevents reconnaissance.

## 3. Strict Decline Reason Privacy
- **Decision**: Administrative decline reasons (`decision_reason`) are stored in PostgreSQL and accessible strictly to the approver on the Account Requests review panel and in the audit log.
- **Enforcement**:
  - The column is explicitly omitted from `/api/auth/me`.
  - The frontend `AccessDeclined` view shows only "Access not granted. Contact PMO." and renders no reason.
  - Decline reasons are never sent to declined users via cookies, URL queries, or API payloads.

## 4. Break-Glass Owner CLI
- **Decision**: Active user roles can never be changed from the frontend approval page. Frontend approvals and declines only apply to accounts currently in `pending` or `declined` states.
- **Active Role Changes**: Changing an active user's role requires server access using the break-glass owner command `npm run set-role -- --email <addr> --role <role>`.
- **Actor Attribution**: All CLI commands write audit log records with actor `"owner-cli"`.
