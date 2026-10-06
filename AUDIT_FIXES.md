# Application audit fix status

2026-10-06. This records the 27 previously reported issue groups. The user-approved
Supabase migration is applied. All 9 existing organization workspaces are preserved.

| # | Issue group | Status and evidence |
|---|---|---|
| 1 | Supabase RLS and API grants | Applied with explicit user approval: 41 application/migration tables have RLS enabled; no PUBLIC/anon/authenticated table grants remain. |
| 2 | Committed credentials | Environment files removed from Git tracking; setup guide redacted; private local files retained; local JWT secret rotated. Exposed database, AI and SMTP credentials still require provider rotation, including credentials retained in Git history. |
| 3 | Identity header bypass | Removed; verified that spoofed headers return 401. |
| 4 | Passwordless login | Production requires password sign-in. Explicit development quick access is restricted to loopback, trusted local origin/host and the four existing role accounts; it uses real Supabase users. Refresh preserves the chosen account. Frontend fake-login fallback removed. |
| 5 | Unauthenticated access administration | Signed-in PMO authorization required; unauthorized requests tested. |
| 6 | Unauthenticated AI and chat APIs | Authentication, owner checks and expensive-operation rate limits added; unauthorized chat reads/deletes tested. |
| 7 | TLS verification disabled | Enabled; official Supabase CA bundled and fingerprint checked. Read-only live connection passed with certificate and hostname verification. |
| 8 | Upload exposure and persistence | Private attachment bytes and metadata are stored in Supabase PostgreSQL, with authentication, ownership and a 10 MB limit. New downloads do not depend on local disk. Two legacy document links reference originals absent from this checkout; those originals require re-upload. |
| 9 | Live schema drift | All migrations applied; live schema comparison reports zero missing tables/columns. |
| 10 | Silent SQLite fallback | Removed. Normal application startup requires PostgreSQL. SQLite is reserved for isolated tests. |
| 11 | Startup after initialization failure | Database/schema failure prevents server startup. Port fallback removed to prevent proxy confusion. |
| 12 | User mass assignment | Profile field whitelist; role/credential/identity changes rejected; hashes excluded from responses. |
| 13 | Incomplete workspace isolation | Programs, knowledge articles, vendors, activity requests and user directory scoped. Project-domain queries filter in the database. Legacy unassigned organizational records are PMO-only until assigned to a workspace. |
| 14 | Reminder delivery/history | Recipients validated and retained; sender identity persisted; modal awaits writes. Assignment notifications created with the task transaction to prevent duplicate client-side delivery. |
| 15 | Private notification access | Recipient/sender access checks; workspace membership checks; read state uses row locks. Dismissal affects only that user. |
| 16 | Dependency advisories | Root, backend and frontend full audits report zero findings. Official patched SheetJS distribution; patched SMTP/UUID; unused scaffolding and circular dependencies removed. |
| 17 | Uncontrolled migrations | Explicit versioned, transactional migrations applied with approval; PostgreSQL startup checks schema without modifying it. |
| 18 | Calendar time mismatch | UI uses HH:mm; backend/API meeting creation tested. |
| 19 | False Microsoft sync success | Deferred integration messages replace success claims. Graph/SSO credentials remain intentionally deferred. |
| 20 | Lost kickoff milestone | Project, allocation, milestones and audit saved together; zero-budget milestone creation tested. |
| 21 | Conflicting project creation routes | Both endpoints share the validated transactional create handler. |
| 22 | Partial task/document writes | Updates, notifications, document versions and audit are transactional; injected audit failures prove rollback. |
| 23 | Hidden load/save failures | Visible retry banner; last valid data retained; invalid JSON throws; writes are not automatically retried after lost responses; forms await confirmed writes. |
| 24 | Zero budget replaced by default | Numeric zero preserved and tested. |
| 25 | Broken lint gate | Correct browser/test globals, unused imports/bindings cleaned, actual missing icons fixed, hook dependencies corrected. Zero errors/warnings. Login styling preserved. |
| 26 | QA script targets live data | Master QA script now explicitly uses disposable SQLite. New full-server security suite is isolated. |
| 27 | Unbounded startup loading | SQL workspace filters and planned scope indexes; unused collections deferred by page; pages loaded as separate bundles. Entry JavaScript reduced from ~1.64 MB to ~486 KB before gzip. |

## Verification

- 72 isolated backend PMO assertions passed.
- 67 full-server security and data integrity assertions passed, including workspace templates, cloud attachment bytes, persisted notification settings and production quick-login restrictions.
- 54 preview session assertions passed for quick login, refresh, account switching, logout, password sign-in and role permissions.
- Resources rendering verified with missing, null, legacy and recorded skills.
- 13 frontend PMO assertions and 14 permission checks passed.
- Frontend lint passed with zero errors and warnings; production build passed.
- Root, backend and frontend dependency audits reported zero advisories.
- Read-only live Supabase TLS connection verified with the official CA.
- Live API writes for workspace, project, task, attachment and chat verified directly in Supabase and again after restarting the server. Original signed session survived. Only verification records were removed.
- Browser interaction was blocked by the browser tool's URL policy; visual UAT is not claimed.

## Pending production steps

The schema, cloud attachment and notification-settings migrations are applied.
The normal application is running on port 5099 against Supabase. Browser-role direct
table access is revoked; the Express backend uses its privileged database connection.

Rotate previously exposed database, AI and SMTP credentials through their providers,
then update private environment configuration. Removing files from tracking does
not revoke secrets or remove them from old Git history. Credentials are not listed here.

Organization deployment and Graph/SSO configuration remain separate operator steps.
Local quick role testing is disabled automatically when NODE_ENV is production.
