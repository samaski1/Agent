# PMO Application

React 19/Vite frontend and Express/Sequelize backend for project delivery, governance and automated PMO follow-up. Normal operation uses Supabase PostgreSQL; application records and uploaded attachment bytes are stored in the database. There is no local database fallback.

See [PMO operating workflows](PMO_WORKFLOWS.md) for the action inbox, planning, RAID, change approvals, baselines, status reports and verification.

## Set up on another computer

Install Node.js 22.12 or later, npm and Git. Your computer needs network access to the configured Supabase database.

Clone the repository and install the locked dependencies:

```sh
git clone https://github.com/samaski1/Agent.git
cd Agent
npm ci
npm ci --prefix backend
npm ci --prefix frontend
```

The project owner has added `backend/.env` to this private repository. A fresh clone includes the backend configuration; keep that file in `backend/.env` and do not overwrite it with the example template. It contains credentials, so restrict repository access and keep server credentials out of frontend variables.

Keep `DATABASE_URL` pointed at the organization's existing Supabase database and `USE_LOCAL_DB=false`. The frontend `.env` is not currently included in the repository. Create it only if it is missing, using PowerShell:

```powershell
if (!(Test-Path frontend/.env)) {
    Copy-Item frontend/.env.example frontend/.env
}
```

For local operation, keep `VITE_API_URL=/api` in `frontend/.env`. Organization Azure client and tenant IDs are only needed when configuring organization sign-in; obtain them from the project owner when that integration is ready. You can also transfer the existing frontend environment file privately. Do not recreate the existing Supabase database or run seed/reset scripts to set up another computer.

Apply the application's versioned schema migration before starting:

```sh
npm run db:migrate --prefix backend
```

Migration versions already applied to the shared database are skipped. Review new migrations before applying them: every computer with this configuration connects to the same database, so changes and saved records are shared.

### Run the complete app on port 5099

```sh
npm run build --prefix frontend
npm start --prefix backend
```

Open [the application](http://127.0.0.1:5099/login). Keep the backend terminal running. Rebuild the frontend after pulling frontend changes.

### Run with frontend development updates

```sh
npm run dev
```

Open [the development frontend](http://localhost:5173/login). Vite runs on port 5173 and proxies `/api` and `/uploads` to the backend on port 5099. Run only one backend instance on that port.

### Update an existing checkout

```sh
git pull --ff-only
npm ci
npm ci --prefix backend
npm ci --prefix frontend
npm run db:migrate --prefix backend
npm run build --prefix frontend
```

Restart the backend after updating. Coordinate changes to the shared environment files with the project owner; do not overwrite the database connection with a local SQLite configuration. The backend loads `backend/.env` directly.

## Database and configuration

Preserve the organization's existing `DATABASE_URL`. Normal development configuration:

```env
PORT=5099
USE_LOCAL_DB=false
NODE_ENV=development
ENABLE_LOCAL_QUICK_LOGIN=true
PMO_AUTOMATION_ENABLED=true
PMO_SCAN_INTERVAL_MS=60000
```

Normal application startup requires PostgreSQL and refuses an outdated or unavailable database. SQLite is reserved for isolated tests; a PostgreSQL failure never switches to a local database. The reviewed migration secures only this application's listed tables, enables RLS and removes browser API grants. The backend authorizes access through Express; the browser does not call Supabase tables directly.

A JWT secret of at least 32 characters is required. TLS certificate verification is enabled; the Supabase CA is included in `backend/certs`. Set `DB_SSL_CA_FILE` only when a different trusted CA is required. Uploads are private by default, limited to 10 MB, stored in PostgreSQL, and can be shared through an accessible project. Workspaces, projects, tasks, chat records and notification preferences also persist in PostgreSQL. Git contains the code and configuration; existing application data stays in Supabase.

Production requires password sign-in and server-verified sessions. Optional local quick access requires development mode, the explicit flag above, a loopback client and a trusted local host/origin; it uses the four existing database accounts. It is never enabled in production. Access approval requires a signed-in PMO account. The authorized Supabase migrations are applied; see [audit fix status](AUDIT_FIXES.md) for verification and remaining credential rotation.

Core PMO workflows work without Microsoft Graph credentials or a live AI gateway. The optional AI integration defaults to the backend proxy and uses local heuristics when unavailable. Organization SSO and Microsoft Graph subscriptions remain deferred until the organization provides its configuration. Local quick access uses existing database users and is disabled in production.

## Troubleshooting setup

- **Database connection or certificate error:** check network access and the configured database host/credentials. Keep TLS verification enabled. Startup will not create a replacement local database.
- **Database schema is outdated:** run `npm run db:migrate --prefix backend`, then restart the backend.
- **Port 5099 is occupied:** stop the previous backend instance before starting another one.
- **Not logged in:** sign in again to establish a server-verified session. Quick access requires development mode and a local browser connection.
- **Project owner membership error:** select an active member of the current workspace, or leave the owner unassigned and assign them after membership is approved.
- **Missing older attachment:** legacy attachment metadata may exist without the original file bytes. Re-upload the original file; metadata alone cannot restore it.

## Verify

```sh
npm run test:pmo --prefix backend
npm run test:security --prefix backend
npm run test:pmo --prefix frontend
npm run test:permissions --prefix frontend
npm run test:resources --prefix frontend
npm run test:daily-plan --prefix frontend
npm run build --prefix frontend
npm run lint --prefix frontend
```

The backend test suites are isolated from Supabase. The optional `preview:pmo` command is for disposable test data only and must not be used for actual work; it resets its synthetic records when stopped. Use `npm start --prefix backend` for real Supabase persistence. Verify test sessions with `npm run test:preview-auth --prefix backend` and Resources rendering with `npm run test:resources --prefix frontend`.
