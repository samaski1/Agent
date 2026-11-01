# Microsoft sign-in and access request setup

The PMO app signs users in through the backend's authorization-code flow. The
React login and sign-up pages send the browser to `/auth/microsoft`; Microsoft
returns to `/auth/microsoft/callback`. The backend validates the ID token,
loads the Microsoft Graph profile, and stores the app session in PostgreSQL.
New users remain pending until an access admin approves their requested role.

## 1. Choose the Microsoft identity to test

The app accepts one token tenant ID and checks it against every ID token.
For the temporary personal-account preview, use the existing `Nexus PMO`
registration and the Microsoft consumer tenant ID
`9188040d-6c67-4c5b-b112-36a304b66dad`. This consumer token ID differs
from the registration's personal Default Directory ID. Microsoft documents
that personal Microsoft account tokens use the consumer ID.

The personal `Nexus PMO` registration has client ID
`fade73ef-3892-478c-a3ba-7b0b6442375e`. Its old Web callback points to
`http://localhost:5000/api/auth/microsoft/callback`; add the current callback
below. For organization deployment, switch to an approved organization
registration and its tenant ID, client ID, credential, and work email domain.

## 2. Configure the Entra registration

- Supported account type: the existing registration supports personal
  Microsoft accounts. For organization deployment, select the organization's
  approved account type.
- Platform: **Web** (the backend exchanges the authorization code with a
  server-side credential). For local Vite development, add
  `http://localhost:5173/auth/microsoft/callback` as a Web redirect URI.
  Vite proxies `/auth` to the backend. For a single-server deployment, use
  `<app-origin>/auth/microsoft/callback` instead.
- API permission: delegated Microsoft Graph `User.Read`, so the backend can
  read the signed-in user's profile. Follow the organization's consent policy.
- Create a client secret or approved confidential-client credential in the
  registration. Store the value only in the backend environment.

Do not add the callback as a SPA redirect URI. Microsoft Graph change
notification subscriptions are unrelated to sign-in and are not required.

## 3. Configure the backend

Set these keys in `backend/.env` or the server's secret store, replacing every
placeholder with the organization's real values:

```env
APP_URL=http://localhost:5173
MICROSOFT_TENANT_ID=<token tenant GUID; consumer ID for personal preview>
MICROSOFT_CLIENT_ID=<application client GUID>
MICROSOFT_CLIENT_SECRET=<server-side secret value>
MICROSOFT_REDIRECT_URI=http://localhost:5173/auth/microsoft/callback
ALLOWED_EMAIL_DOMAIN=<approved email domain; outlook.com for personal preview>
```

Use the same hostname in the browser, `APP_URL`, and the redirect URI. For local
development, use `http://localhost:5173`. Production requires an HTTPS origin.
The frontend needs its normal `VITE_API_URL=/api`; it does not need the Microsoft
client secret or a separate MSAL registration for this backend flow.

Restart the backend, then run:

```powershell
npm.cmd run auth:check --prefix backend
npm.cmd run test:microsoft-config --prefix backend
```

`auth:check` checks the local configuration's shape. A live sign-in with an
Microsoft account is still needed to verify the Entra registration, consent,
callback, Graph profile read, database link, and app session. A new user can
submit the Request access form and sign in with Microsoft; an access admin then
reviews the request before the user can enter work areas.
