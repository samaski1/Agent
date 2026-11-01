# Implementation Progress: Account Approval for Microsoft Sign-In

## Milestone Overview
Replaced prior automatic role-assignment and account-creation rules for Microsoft Entra ID sign-in with an approval-gated state machine. New users who sign in via Microsoft enter a `pending` state with no role until evaluated by the designated PMO approver on the Account Requests management screen.

---

## 1. Database Schema & Migration (`20261010_account_approval`)
- **Applied Migration**: `backend/migrations/20261010_account_approval.js`
- **Reversibility**: Full reversible `up()` and `down()` lifecycle steps verified against PostgreSQL.
- **Columns Added to `users`**:
  - `status VARCHAR(20) NOT NULL DEFAULT 'pending'`
  - `access_requested_at TIMESTAMPTZ`
  - `last_sign_in_attempt_at TIMESTAMPTZ`
  - `decided_at TIMESTAMPTZ`
  - `decided_by VARCHAR(255) REFERENCES users(id) ON DELETE SET NULL`
  - `decision_reason TEXT` (max 500 characters, plain text)
  - `is_access_approver BOOLEAN NOT NULL DEFAULT false`
  - `entra_oid VARCHAR(255)`
- **Constraints & Indexes**:
  - `users_status_check`: `CHECK (status IN ('pending', 'active', 'declined', 'deactivated'))`
  - `users_role_check`: `CHECK ((status IN ('pending', 'declined') AND role IS NULL) OR (status = 'active' AND role IN ('user', 'manager', 'pmo', 'leadership')) OR (status = 'deactivated' AND (role IS NULL OR role IN ('user', 'manager', 'pmo', 'leadership'))))`
  - `users_lower_email_uidx`: `CREATE UNIQUE INDEX users_lower_email_uidx ON users (LOWER(email))`
  - `users_entra_oid_uidx`: `CREATE UNIQUE INDEX users_entra_oid_uidx ON users (entra_oid) WHERE entra_oid IS NOT NULL`
  - `users_single_access_approver_uidx`: `CREATE UNIQUE INDEX users_single_access_approver_uidx ON users (is_access_approver) WHERE is_access_approver = true`
- **Existing Data Normalization**:
  - Rows with no role became `status = 'pending'`, `role = NULL`.
  - Rows with a role became `status = 'active'`, roles normalized to lowercase: `'pmo'`, `'manager'`, `'user'`, `'leadership'`.
  - User `u1` (`thrishin.anchan@gmail.com`) designated as active PMO access approver (`is_access_approver = true`).

---

## 2. Microsoft Sign-In Resolution Flow
- Implemented in `backend/routes/auth.js` (`/api/auth/microsoft/callback`):
  1. Tenant ID verification (`tid === TENANT_ID`). Rejection audits `bad_tenant` and creates no row.
  2. Lookup by `entra_oid`: updates name and lowercase email. If new email is already claimed by another row, retains stored email and audits `email_conflict`.
  3. Lookup by `lower(email)`: if found with no `entra_oid`, links with conditional `UPDATE ... WHERE entra_oid IS NULL`. If found with a different `entra_oid`, rejects and audits `ambiguous_match`.
  4. Row creation: `status = 'pending'`, `role = NULL`, `access_requested_at = NOW()`. Handled with concurrency conflict resolution.
  5. Post-resolution status branching:
     - `deactivated`: Rejects with generic error; no session created; audits `deactivated_sign_in_attempt`.
     - `pending` / `declined`: Issues session; sets `last_sign_in_attempt_at`; routes to `/access-pending`.
     - `active`: Issues session; sets `last_login`; routes to `/`.

---

## 3. Approver Endpoints & Route Security
- Mounted in `backend/routes/account-requests.js` at `/api/account-requests`:
  - `GET /api/account-requests?status=pending|declined`: Lists requests with requested status filter.
  - `POST /api/account-requests/:userId/approve`: Validates `Origin === APP_ORIGIN`, validates role, atomically transitions to active with role, audits `account_approved`, returns 409 on conflict.
  - `POST /api/account-requests/:userId/decline`: Validates `Origin === APP_ORIGIN`, validates required plain-text reason (<= 500 chars), atomically transitions to declined, audits `account_declined`, returns 409 on conflict.
  - 404 Cloaking: For any user who is not the active PMO approver (or when no approver is set), routes return 404 with standard `{ "error": "Not found" }`.

---

## 4. Owner CLI Management
- Implemented in `backend/bin/owner-cli.js`:
  - `npm run set-role -- --email <addr> --role <role>` (break-glass role assignment)
  - `npm run deactivate-user -- --email <addr>` (deactivates user, revokes sessions, clears approver flag)
  - `npm run reactivate-user -- --email <addr> --role <role>` (reactivates with role)
  - `npm run set-access-approver -- --email <addr> [--replace]` (atomic approver reassignment)
  - `npm run clear-access-approver`
  - `npm run list-account-requests`
- All commands write audit logs with actor `"owner-cli"` and never output secrets.

---

## 5. Frontend Pages & Experience
- `frontend/src/pages/AccessPending.jsx`: Renders "Access pending. Contact PMO." with account info, "Check again", and "Sign out".
- `frontend/src/pages/AccessDeclined.jsx`: Renders "Access not granted. Contact PMO." with account info, "Check again", and "Sign out". Never reveals decision reasons.
- `frontend/src/pages/AccountRequests.jsx`: Approver-only page with Pending and Declined tabs, role assignment dropdown, reason counter, 409 conflict notifications, single-click submission locks, and HTML escaping.
- Navigation in `frontend/src/components/Sidebar.jsx`: "Account requests" visible strictly to `currentUser.is_access_approver === true`.
