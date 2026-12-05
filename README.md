# PMO Application

React 19/Vite frontend and Express/Sequelize backend for project delivery, governance and automated PMO follow-up. The checked-in local configuration uses `backend/database.shared.sqlite`, a point-in-time copy of the PMO database. Set `USE_LOCAL_DB=false` with a valid `DATABASE_URL` to use PostgreSQL instead.

See the [documentation index](docs/README.md) for setup and architecture guides. The older [PMO operating workflows](docs/archive/PMO_WORKFLOWS.md) document records the original delivery design.
For immediate Outlook notifications from a personal account on one PC, see [the local Outlook pilot](docs/guides/OUTLOOK_INTEGRATION.md#local-personal-account-notification-pilot).

## Repository layout

| Path | Purpose |
| --- | --- |
| `frontend/` | React application, assets, and frontend tests |
| `backend/` | Express API, database models, migrations, services, and backend tests |
| `shared/` | Code shared by the frontend and backend |
| `docs/guides/` | Current integration and transfer guides |
| `docs/architecture/` and `docs/presentations/` | Architecture diagrams and presentation assets |
| `docs/archive/` | Historical plans, audits, and the superseded setup guide |
| `docs/archive/PMO-chat.txt` | Conversation export for this checkout; credential-shaped values are redacted |
| `scripts/legacy/` | Older file-download utilities retained for reference |

## Set up on your organization PC (Windows)

Install Git and Node.js 22.12 or later. The PC must be able to reach GitHub and Microsoft's sign-in service. PostgreSQL access is needed only if you switch from the included SQLite database. Clone the private repository with your authorized GitHub account, then run these commands in PowerShell:

```powershell
git clone https://github.com/samaski1/Agent.git
Set-Location Agent
npm.cmd ci
npm.cmd ci --prefix backend
npm.cmd ci --prefix frontend
```

Use `backend/.env.example` as the configuration reference and put machine-specific NVIDIA settings in `backend/.env.local` or a secure server environment. `backend/.env.local` and `frontend/.env` are ignored by Git. **This checkout already tracks `backend/.env` and an encrypted Outlook connection file, so Git ignore does not protect those historical files.** Do not add new credentials to a commit; repository owners should rotate any active credentials previously committed. Keep database, session, Microsoft, and NVIDIA credentials on the backend only; never put them in a `VITE_` variable. If a key is already set in the tracked `backend/.env`, the process environment takes precedence over it.

For the **current personal Microsoft preview**, use the authorized personal Microsoft app registration and its backend client secret. Open **`http://localhost:5173/login`** exactly: `APP_URL` and the Web callback must use `localhost`, not `127.0.0.1`. For the included SQLite snapshot, set `PORT=5102`, `USE_LOCAL_DB=true` and `LOCAL_DB_PATH=database.shared.sqlite`. Each clone receives a snapshot with authentication records sanitized; it still contains project and workspace data. Changes made on one PC do not sync to another PC through Git automatically.

To sign in with an **organization work account**, first register a confidential **Web** app in the organization's Entra tenant and add `http://localhost:5173/auth/microsoft/callback` as its redirect URI. Then configure these backend process environment variables on the PC running the backend: `MICROSOFT_TENANT_ID`, `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` and `ALLOWED_EMAIL_DOMAIN`. Keep `APP_URL=http://localhost:5173` and `MICROSOFT_REDIRECT_URI=http://localhost:5173/auth/microsoft/callback` if you keep the documented ports and hostname. The personal preview registration will not authenticate the organization's work accounts. New work accounts must request access and be approved in the app. See [Microsoft sign-in setup](docs/guides/AZURE_SSO_SETUP_GUIDE.md) for registration details.

Check the configuration without printing credential values, then apply any pending versioned migrations:

```powershell
npm.cmd run auth:check --prefix backend
npm.cmd run db:migrate --prefix backend
```

Already-applied migrations are skipped. Do not run seed or reset scripts on the included database. If you switch to Supabase and the PC's network is IPv4-only, use the project's **Session pooler** connection string from Supabase's Connect dialog for `DATABASE_URL`. Keep TLS verification enabled; see [Supabase connection options](https://supabase.com/docs/guides/database/connecting-to-postgres).

### Run locally with frontend development updates

```powershell
npm.cmd run dev
```

Open [the development frontend](http://localhost:5173/login). Vite serves port 5173 and proxies `/auth`, `/api` and `/uploads` to the backend on port 5102. The development backend watches source changes and reloads its routes automatically. Keep the terminal running and run only one backend instance on that port. If port 5173 is occupied, stop the older Vite instance rather than letting Vite choose a new port: the Microsoft callback is registered for 5173.

### Run the built app from one server

For this mode, first register `http://localhost:5102/auth/microsoft/callback` as another **Web** redirect URI in Entra, then set `APP_URL=http://localhost:5102` and `MICROSOFT_REDIRECT_URI=http://localhost:5102/auth/microsoft/callback` for the backend process:

```powershell
npm.cmd run build --prefix frontend
npm.cmd start --prefix backend
```

Open `http://localhost:5102/login`. Keep the backend terminal running. Build the frontend again after pulling frontend changes. For an organization-hosted deployment, use an HTTPS origin and register that exact HTTPS callback instead of a localhost URL.

### Update an existing checkout

```powershell
git pull --ff-only
npm.cmd ci
npm.cmd ci --prefix backend
npm.cmd ci --prefix frontend
npm.cmd run db:migrate --prefix backend
npm.cmd run build --prefix frontend
```

Restart the backend after updating. `git pull` updates the tracked SQLite snapshot **and the tracked `backend/.env`**; it leaves ignored `.env.local` files alone. Compare local database and configuration changes before pulling.

## Database and configuration

The checked-in local configuration uses this SQLite snapshot:

```env
PORT=5102
USE_LOCAL_DB=true
LOCAL_DB_PATH=database.shared.sqlite
NODE_ENV=development
ENABLE_LOCAL_QUICK_LOGIN=true
PMO_AUTOMATION_ENABLED=true
PMO_SCAN_INTERVAL_MS=60000
```

The backend uses SQLite only when `USE_LOCAL_DB=true`; a PostgreSQL failure never silently switches databases. To use PostgreSQL, set `USE_LOCAL_DB=false` and configure `DATABASE_URL`. The backend authorizes access through Express; the browser does not call database tables directly.

The repository already tracks `backend/database.shared.sqlite`, `backend/database.sqlite`, and an encrypted `.pmo-backup` file. The local launcher can use an ignored `backend/database.runtime.sqlite`; that file is a machine-local working copy and is not automatically included in a push. Confirm the intended data audience before distributing any snapshot.

A JWT secret of at least 32 characters is required. TLS certificate verification is enabled for PostgreSQL; the Supabase CA is included in `backend/certs`. Set `DB_SSL_CA_FILE` only when a different trusted CA is required. Uploads are private by default, limited to 10 MB, stored in the configured database, and can be shared through an accessible project. The committed SQLite file is a snapshot, not a live multi-PC database.

Production supports Microsoft sign-in and server-verified sessions; the existing password sign-in endpoint also remains available. Optional local quick access requires development mode, the explicit flag above, a loopback client and a trusted local host/origin; it uses the four existing database accounts. It is never enabled in production. The separate local access-admin portal is available at `http://localhost:5173/admin/login`; it creates a server-backed session only for the active designated access approver. New users submit an access request and that access admin approves their role. The authorized Supabase migrations are applied; see the historical [audit fix status](docs/archive/AUDIT_FIXES.md) for its verification record and remaining credential rotation.

The admin portal and standard app use separate session cookies, so both can stay open in the same browser. A new signup appears in Pending only after Microsoft sign-in with the same email. Previously approved accounts appear in the admin portal's Approved tab; signing up again with an active email does not create another request.

Access Admin can manage accounts in the **Users** tab. **Delete user** requires one confirmation and immediately revokes sessions and workspace membership. Open tasks become unassigned; active project manager or PMO ownership must be reassigned first. It removes the person's sign-in identifiers and contact details, while retaining a minimal account record for completed work history and to prevent reuse of a verified employee ID. Access Admin accounts cannot be deleted in this portal. The sun/moon button switches the Admin portal between dark and light themes.

PMO and Managers see verified employee IDs when choosing task assignees or project owners. Existing active accounts awaiting Access Admin backfill show **ID not verified** with their email. Assignment controls still save the internal user ID; the general team directory does not expose employee IDs.

Core PMO workflows work without Microsoft Graph change-notification subscriptions or a live AI gateway. Copilot uses the backend NVIDIA proxy and shows an unavailable message when the provider cannot answer. Microsoft sign-in needs the Entra app registration details below; change-notification subscriptions are separate and can remain deferred. Local quick access uses existing database users and is disabled in production.

### OneDrive workspace links

Open **Workspaces**, choose a workspace you belong to, and select **OneDrive**. Active PMO and Manager members can maintain file and folder links. Leadership and Team Members can open saved links, subject to the file permissions in Microsoft. This feature works without connecting the PMO app to Microsoft Graph.

### Team billing and Copilot

Managers and workspace Leadership can assign a monthly booking, edit it by reopening and reconfirming the saved dates, or remove it before an approved billing document closes the month. A billing day is nine hours. Confirmed booked hours contribute saved internal cost to project expenditure; client billing forecast uses the separate saved client rate. Approved time replaces matching booked hours without double counting. Removing a booking releases its unapproved booked cost and days while preserving approved time and an audit event.

For NVIDIA Copilot, set `NVIDIA_API_KEY` in the ignored `backend/.env.local` or the backend process environment. The default model is `nvidia/nemotron-3.5-lightning-30b-a3b`; `NVIDIA_MODEL` can select another compatible model. Restart the backend and check `/api/ai/status` for `nvidiaConfigured: true`, then make one authenticated chat request to verify actual provider access. A configured status alone does not prove a reply will succeed.

### Complete Microsoft sign-in setup

Register a **Web** application in the organization's Microsoft Entra tenant. The backend uses authorization code flow with PKCE and a server-side client secret. Add the exact redirect URI for the origin users open in their browser. For Vite development at `http://localhost:5173`, register `http://localhost:5173/auth/microsoft/callback`; Vite proxies `/auth` to the backend. For the single-server build at `http://127.0.0.1:5102`, register `http://127.0.0.1:5102/auth/microsoft/callback` and set `APP_URL` to that origin. Use the same hostname throughout a sign-in attempt so the login transaction cookie reaches the callback. Production needs HTTPS.

Set these variables in the backend process environment using the actual app registration values. Do not add a new secret to the tracked `backend/.env`:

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
- **Port 5102 is occupied:** stop the previous backend instance before starting another one.
- **Not logged in:** sign in again to establish a server-verified session. Quick access requires development mode and a local browser connection.
- **Project owner membership error:** select an active member of the current workspace, or leave the owner unassigned and assign them after membership is approved.
- **Missing older attachment:** legacy attachment metadata may exist without the original file bytes. Re-upload the original file; metadata alone cannot restore it.

## Project expenses

Every work login has **Project Expenses** and a header action to raise a claim against an open project in an active workspace they belong to, including projects in Planning. Team members and PMO submit to the project's active manager; a project without one must have a manager assigned before submission. Manager claims go to Leadership to prevent self-approval; Leadership claims need a peer approver. PMO can set workspace policy and project T&E allocations from the expense page. Receipts are stored privately in the database and served only through scoped authenticated routes. Approved claims post once to a separate expense ledger; the Budget page and PMO reports include that ledger alongside recorded delivery spend.

SQLite startup creates the expense schema and approval/audit triggers. For PostgreSQL, run `npm run db:migrate --prefix backend` before restarting the backend. Test the isolated expense workflow with `npm run test:expenses --prefix backend`.

## Verify

```sh
npm run test:expenses --prefix backend
npm run test:pmo --prefix backend
npm run test:security --prefix backend
npm run test:billing-allocations --prefix backend
npm run test:nvidia-ai --prefix backend
npm run test:pmo --prefix frontend
npm run test:permissions --prefix frontend
npm run test:resources --prefix frontend
npm run test:daily-plan --prefix frontend
npm run build --prefix frontend
npm run lint --prefix frontend
```

The backend test suites are isolated from Supabase. The optional `preview:pmo` command is for disposable test data only and must not be used for actual work; it resets its synthetic records when stopped. Use `npm start --prefix backend` for real Supabase persistence. Verify test sessions with `npm run test:preview-auth --prefix backend` and Resources rendering with `npm run test:resources --prefix frontend`.
