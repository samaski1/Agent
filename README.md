# PMO Application

React 19/Vite frontend and Express/Sequelize backend for project delivery, governance and automated PMO follow-up. Normal operation uses Supabase PostgreSQL; application records and uploaded attachment bytes are stored in the database. There is no local database fallback.

See [PMO operating workflows](PMO_WORKFLOWS.md) for the action inbox, planning, RAID, change approvals, baselines, status reports and verification.

## Set up on your organization PC (Windows)

Install Git and Node.js 22.12 or later. The PC must be able to reach GitHub, Microsoft's sign-in service and the configured Supabase PostgreSQL host. Clone the private repository with your authorized GitHub account, then run these commands in PowerShell:

```powershell
git clone https://github.com/samaski1/Agent.git
Set-Location Agent
npm.cmd ci
npm.cmd ci --prefix backend
npm.cmd ci --prefix frontend
```

The private repository includes `backend/.env` and `frontend/.env`. Confirm both files exist after cloning. `backend/.env` contains the Supabase connection, the application session secret and the Microsoft confidential-client credential; only the backend reads those values. `frontend/.env` contains browser settings, including `VITE_API_URL=/api`. Do not copy the Microsoft client secret or `DATABASE_URL` into a `VITE_` variable. Limit access to the repository and to the organization PC accordingly.

For the **current personal Microsoft preview**, keep the committed `backend/.env` values and sign in with the same eligible personal Microsoft account. Open **`http://localhost:5173/login`** exactly: the configured `APP_URL` and Web callback use `localhost`, not `127.0.0.1`. Leave `PORT=5099` and `USE_LOCAL_DB=false`. Both computers use the same Supabase database, so saved workspaces and tasks appear on either PC for accounts with access.

To sign in with an **organization work account**, first register a confidential **Web** app in the organization's Entra tenant and add `http://localhost:5173/auth/microsoft/callback` as its redirect URI. Then change these keys in `backend/.env` on the PC running the backend: `MICROSOFT_TENANT_ID`, `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` and `ALLOWED_EMAIL_DOMAIN`. Keep `APP_URL=http://localhost:5173` and `MICROSOFT_REDIRECT_URI=http://localhost:5173/auth/microsoft/callback` if you keep the documented ports and hostname. The personal preview registration will not authenticate the organization's work accounts. New work accounts must request access and be approved in the app. See [Microsoft sign-in setup](AZURE_SSO_SETUP_GUIDE.md) for registration details.

Check the configuration without printing credential values, then apply any pending versioned migrations:

```powershell
npm.cmd run auth:check --prefix backend
npm.cmd run db:migrate --prefix backend
```

Already-applied migrations are skipped. The database is shared; do not run seed or reset scripts on it. If the PC's network is IPv4-only and the configured direct Supabase connection cannot connect, use the project's **Session pooler** connection string from Supabase's Connect dialog for `DATABASE_URL`. Keep TLS verification enabled; see [Supabase connection options](https://supabase.com/docs/guides/database/connecting-to-postgres).

### Run locally with frontend development updates

```powershell
npm.cmd run dev
```

Open [the development frontend](http://localhost:5173/login). Vite serves port 5173 and proxies `/auth`, `/api` and `/uploads` to the backend on port 5099. Keep the terminal running and run only one backend instance on that port. If port 5173 is occupied, stop the older Vite instance rather than letting Vite choose a new port: the Microsoft callback is registered for 5173.

### Run the built app from one server

For this mode, first register `http://localhost:5099/auth/microsoft/callback` as another **Web** redirect URI in Entra, then set `APP_URL=http://localhost:5099` and `MICROSOFT_REDIRECT_URI=http://localhost:5099/auth/microsoft/callback` in `backend/.env`:

```powershell
npm.cmd run build --prefix frontend
npm.cmd start --prefix backend
```

Open `http://localhost:5099/login`. Keep the backend terminal running. Build the frontend again after pulling frontend changes. For an organization-hosted deployment, use an HTTPS origin and register that exact HTTPS callback instead of a localhost URL.

### Update an existing checkout

```powershell
git pull --ff-only
npm.cmd ci
npm.cmd ci --prefix backend
npm.cmd ci --prefix frontend
npm.cmd run db:migrate --prefix backend
npm.cmd run build --prefix frontend
```

Restart the backend after updating. `git pull` also updates the tracked environment files; compare any PC-specific credential or URL changes before pulling. Do not replace the shared Supabase connection with a local SQLite configuration.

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

Production supports Microsoft sign-in and server-verified sessions; the existing password sign-in endpoint also remains available. Optional local quick access requires development mode, the explicit flag above, a loopback client and a trusted local host/origin; it uses the four existing database accounts. It is never enabled in production. The separate local access-admin portal is available at `http://localhost:5173/admin/login`; it creates a server-backed session only for the active designated access approver. New users submit an access request and that access admin approves their role. The authorized Supabase migrations are applied; see [audit fix status](AUDIT_FIXES.md) for verification and remaining credential rotation.

The admin portal and standard app use separate session cookies, so both can stay open in the same browser. A new signup appears in Pending only after Microsoft sign-in with the same email. Previously approved accounts appear in the admin portal's Approved tab; signing up again with an active email does not create another request.

Core PMO workflows work without Microsoft Graph change-notification subscriptions or a live AI gateway. The optional AI integration defaults to the backend proxy and uses local heuristics when unavailable. Microsoft sign-in needs the Entra app registration details below; change-notification subscriptions are separate and can remain deferred. Local quick access uses existing database users and is disabled in production.

### Complete Microsoft sign-in setup

Register a **Web** application in the organization's Microsoft Entra tenant. The backend uses authorization code flow with PKCE and a server-side client secret. Add the exact redirect URI for the origin users open in their browser. For Vite development at `http://localhost:5173`, register `http://localhost:5173/auth/microsoft/callback`; Vite proxies `/auth` to the backend. For the single-server build at `http://127.0.0.1:5099`, register `http://127.0.0.1:5099/auth/microsoft/callback` and set `APP_URL` to that origin. Use the same hostname throughout a sign-in attempt so the login transaction cookie reaches the callback. Production needs HTTPS.

Set these values in `backend/.env` (or server environment), using the actual app registration values:

```env
MICROSOFT_TENANT_ID=<organization tenant GUID>
MICROSOFT_CLIENT_ID=<application client GUID>
MICROSOFT_CLIENT_SECRET=<client secret value>
MICROSOFT_REDIRECT_URI=http://localhost:5173/auth/microsoft/callback
APP_URL=http://localhost:5173
ALLOWED_EMAIL_DOMAIN=<approved work-email domain>
```

The redirect must be registered as **Web**, not SPA, because the backend exchanges the code using the client secret. Add delegated Microsoft Graph `User.Read` permission for the profile lookup and grant consent according to organization policy. Graph subscriptions are not required for sign-in. Restart the backend after setting the variables, then run `npm run auth:check --prefix backend`. `GET /auth/config` reports `microsoftConfigured: true` when the local configuration is structurally complete; neither check proves the app registration, consent, database writes, or live sign-in. A pending sign-up is stored in PostgreSQL and must be approved before work access. The Microsoft secret must stay on the backend.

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
