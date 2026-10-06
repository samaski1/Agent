# PMO Application

React 19/Vite frontend and Express/Sequelize backend for project delivery, governance and automated PMO follow-up. Normal operation uses Supabase PostgreSQL; application records and uploaded attachment bytes are stored in the database. There is no local database fallback.

See [PMO operating workflows](PMO_WORKFLOWS.md) for the action inbox, planning, RAID, change approvals, baselines, status reports and verification.

## Run locally

Use Node.js 22.12 or later and npm.

```sh
npm install
npm run install-all
npm run dev
```

The frontend uses Vite on port 5173 and proxies API requests to port 5099. For the single-port application, run `npm run build --prefix frontend`, then `npm start --prefix backend`, and open `http://127.0.0.1:5099/login`.

## Database and configuration

Keep environment files private. Preserve the organization's existing DATABASE_URL. Normal development configuration:

```env
PORT=5099
USE_LOCAL_DB=false
NODE_ENV=development
ENABLE_LOCAL_QUICK_LOGIN=true
PMO_AUTOMATION_ENABLED=true
PMO_SCAN_INTERVAL_MS=60000
```

Local storage is `backend/database.sqlite`. PostgreSQL uses `DATABASE_URL`. Local SQLite must be selected explicitly; a PostgreSQL failure never changes the database. PostgreSQL schema changes are applied explicitly with `npm run db:migrate --prefix backend` before starting the server. Startup refuses an outdated or unavailable database. The reviewed migration secures only this application's listed tables, enables RLS and removes browser API grants. The backend authorizes access through Express; the browser does not call Supabase tables directly.

Use private environment files based on the provided `.env.example` templates. A private JWT secret of at least 32 characters is required. TLS certificate verification is enabled; add the organization's CA through `DB_SSL_CA_FILE` if needed. Uploads are private by default, limited to 10 MB, stored in PostgreSQL, and can be shared through an accessible project. Notification preferences also persist in PostgreSQL.

Production requires password sign-in and server-verified sessions. Optional local quick access requires development mode, the explicit flag above, a loopback client and a trusted local host/origin; it uses the four existing database accounts. It is never enabled in production. Access approval requires a signed-in PMO account. The authorized Supabase migrations are applied; see [audit fix status](AUDIT_FIXES.md) for verification and remaining credential rotation.

Core PMO workflows work without Microsoft Graph credentials or a live AI gateway. The optional AI integration defaults to the backend proxy and uses local heuristics when unavailable. Login/SSO configuration is unchanged and remains deferred for the organization rollout.

## Verify

```sh
npm run test:pmo --prefix backend
npm run test:security --prefix backend
npm run test:pmo --prefix frontend
npm run test:permissions --prefix frontend
npm run build --prefix frontend
npm run lint --prefix frontend
```

The backend test suites are isolated from Supabase. The optional `preview:pmo` command is for disposable test data only and must not be used for actual work; it resets its synthetic records when stopped. Use `npm start --prefix backend` for real Supabase persistence. Verify test sessions with `npm run test:preview-auth --prefix backend` and Resources rendering with `npm run test:resources --prefix frontend`.
