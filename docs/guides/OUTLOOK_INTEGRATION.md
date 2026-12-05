# Outlook delivery and PMO action intake

## Role-based email delivery

New major work events use the same responsive Deloitte PMO email layout, with HTML and a plain-text alternative. The layout fills the available Outlook reading pane up to 960 px. The app sends each eligible event immediately; routine edits remain in the in-app notification stream. Existing notifications are never backfilled when a sender is connected.

| Role | Major mail received |
| --- | --- |
| Team Member | Assigned or reassigned tasks, due-today and overdue actions, PMO completion reminders, blockers, their own leave decisions and billability changes. |
| Manager | Actions and escalations on managed projects, 80% budget alerts, assigned leave reviews, change decisions, schedule exceptions and approved reports. |
| PMO | Assigned governance actions, RAID issues, escalations, overdue commitments and report sign-off notices. |
| Leadership | Approved reports, 80% budget alerts, assigned leave reviews, material financial or change decisions, and critical governance escalations. |
| Access Admin | Access requests requiring action; no project mail without a project role. |

Any workspace role can receive task assignment and reminder emails when that person is the current assignee. Personal billability emails show the booking change without client rates or internal costs. Only the sender needs to connect Outlook; recipients use the email address saved on their active PMO account.

The worker rechecks active account, workspace membership, role, project access, the current assignee or action owner where applicable, and the recipient's immediate-email preference before sending. A stable notification ID and outbox dedupe key prevent duplicate sends. PMO users can review `failed` and `uncertain` deliveries in **Settings → Integrations**, scoped to their workspaces; report delivery status also appears on the report screen. `202 Accepted` means Microsoft accepted the request, not that it reached the inbox. Emails contain a direct app link only when `PUBLIC_APP_URL` is configured to an origin reachable by recipients. A localhost-only installation instead tells recipients to open the app on its configured computer.

When a report is signed off, eligible active PMO, Manager and Leadership members receive an in-app notice. Full Outlook delivery also queues one role-filtered PDF per eligible workspace member, addressed to their account email. This works with the personal or organization mailbox. The personal sender can queue reports while disconnected and omits the app link if there is no shared `PUBLIC_APP_URL`. The organization sender requires a shared URL. Use **Reports → Report email status** to check delivery or retry a definite failure. Team Members and Access Admins receive their own alerts; their existing access roles do not include workspace status reports.

The restricted rollout sends account approval confirmations and, when `OUTLOOK_TASK_ASSIGNMENT_EMAILS=true`, new task-assignment emails. Other task alerts, report emails, and Outlook action intake remain disabled while `OUTLOOK_APPROVAL_ONLY=true`. Use one of the sender setups below.

## Personal Outlook.com sender on this installation

This installation can send approval confirmations and, with the explicit pilot switch below, major work alerts from a **personal Outlook.com account**. Microsoft Graph supports delegated `Mail.Send` for personal accounts. The account owner must sign in once and consent; the company mailbox application RBAC steps below do not apply to that personal address. [Graph sendMail permissions](https://learn.microsoft.com/en-us/graph/api/user-sendmail?view=graph-rest-1.0)

1. An app administrator creates a **separate mail-sender app registration** so the existing PMO sign-in app is left as configured. Include **Personal Microsoft accounts** among its supported account types. Under **Authentication → Advanced settings**, set **Allow public client flows** to **Yes** and save; device-code sign-in requires a public client. Add delegated Microsoft Graph `Mail.Send` and `User.Read`; the account owner grants consent. There is no app-only `Mail.Send` grant for the personal sender. [Supported account types](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app), [public client setup](https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-registration), [Graph permissions](https://learn.microsoft.com/en-us/graph/permissions-reference)
2. Put `OUTLOOK_PERSONAL_ENABLED=true` and a randomly generated 64-character hexadecimal `OUTLOOK_PERSONAL_TOKEN_KEY` in backend `.env.local` or a secure backend secret store. Never put the key or a refresh token in Git, chat, or frontend settings. For the restricted setup, keep `OUTLOOK_APPROVAL_ONLY=true` and `OUTLOOK_INTAKE_ENABLED=false`; set `OUTLOOK_TASK_ASSIGNMENT_EMAILS=true` to queue new task assignments only. For full personal pilot delivery, use the settings below. Direct links appear only when `PUBLIC_APP_URL` is reachable by recipients.
3. Restart the updated backend. In **Admin portal → Account requests → Approved → PMO email sender**, enter the sender Outlook.com address and the separate mail app's **application/client ID**. Select **Connect Outlook**. The account owner follows the Microsoft link and enters the displayed device code, then grants permission. The backend verifies the signed-in email matches the entered sender and stores the refresh token encrypted in ignored local storage.
4. Run `node scripts/check-outlook-approval.js` from `backend`. Approve a test account and check the admin email status, the sender's Sent Items, and the recipient inbox. `Accepted by Microsoft` records Graph acceptance, not guaranteed inbox delivery.

The local sender is not connected until step 3 completes. Enabled task assignments remain queued until the sender is connected. In restricted mode, approval emails also wait for a reachable `PUBLIC_APP_URL`. In full personal delivery mode, approval emails can omit the sign-in link and tell recipients to open the app on its configured computer. Existing task notifications are not backfilled. No personal Outlook password is entered into this app.

## Alternative: company Microsoft 365 mailbox setup

1. Create a dedicated PMO mailbox and a separate confidential Entra app for sending. Do not reuse the user's Microsoft sign-in app.
2. In Exchange Online, register the app's service principal and assign **Application Mail.Send** with a management scope containing only the PMO mailbox. Do not also grant unscoped organization-wide Entra `Mail.Send`: Entra and Exchange grants are additive. Use `Test-ServicePrincipalAuthorization` against the PMO mailbox and a different mailbox; only the PMO mailbox should be in scope. Follow [Microsoft's Exchange application RBAC instructions](https://learn.microsoft.com/en-gb/exchange/permissions-exo/application-rbac).

   An Exchange administrator can use the following PowerShell after the dedicated mailbox and Entra app/service principal exist. Use the **service principal object ID** from Enterprise applications, not the app registration object ID. Replace the example addresses and IDs, then inspect both authorization results before continuing:

   ```powershell
   Connect-ExchangeOnline
   $sendingAppId = '<dedicated-app-client-id>'
   $sendingServicePrincipalId = '<enterprise-app-service-principal-object-id>'
   $sendingMailbox = 'pmo@example.com'
   $otherMailbox = 'someone-else@example.com'
   New-ServicePrincipal -AppId $sendingAppId -ObjectId $sendingServicePrincipalId -DisplayName 'PMO approval sender'
   New-ManagementScope -Name 'PMO approval mailbox' -RecipientRestrictionFilter "EmailAddresses -eq 'smtp:$sendingMailbox'"
   New-ManagementRoleAssignment -App $sendingServicePrincipalId -Role 'Application Mail.Send' -CustomResourceScope 'PMO approval mailbox'
   Test-ServicePrincipalAuthorization -Identity $sendingServicePrincipalId -Resource $sendingMailbox
   Test-ServicePrincipalAuthorization -Identity $sendingServicePrincipalId -Resource $otherMailbox
   ```

   The `Application Mail.Send` result must show `InScope=True` for the sending mailbox and `InScope=False` for the other mailbox. Exchange's test does not include permissions separately granted in Entra, so also confirm the app has no unscoped Entra `Mail.Send` grant. Exchange permission changes can take time to propagate to Graph.
3. Put the app credentials in the backend secret store and configure these environment values. Keep the secret out of Git, chat, and frontend settings:

   ```text
   OUTLOOK_APPROVAL_ONLY=true
   OUTLOOK_ENABLED=true
   OUTLOOK_TENANT_ID=<Entra tenant ID>
   OUTLOOK_CLIENT_ID=<application ID>
   OUTLOOK_CLIENT_SECRET=<secret>
   OUTLOOK_PMO_MAILBOX=pmo@example.com
   OUTLOOK_INTAKE_ENABLED=false
   PUBLIC_APP_URL=<reachable PMO application origin>
   ```

   `PUBLIC_APP_URL` must be a URL the approved person can open. A `localhost` link only works on the same computer as the app. Run `node scripts/check-outlook-approval.js` from `backend` after configuration; it reports missing settings without printing credential values.

4. Apply backend migrations and restart the backend serving the admin portal. The worker upgrades already queued approval confirmations and marks older queued task, digest, and report emails as skipped. New non-approval emails cannot enter the outbox while approval-only mode is active. Outlook intake stays off even if `OUTLOOK_INTAKE_ENABLED` was accidentally enabled.
   A secondary local backend may run with `PMO_AUTOMATION_ENABLED=false`, `PMO_BACKUP_ENABLED=false`, and `OUTLOOK_WORKER_ENABLED=true` when the primary backend cannot be stopped; open that secondary port for the admin portal so its requests use the updated API. Do not run two Outlook workers with the same configured mailbox.
5. Approve a **test** account using a real Outlook recipient. Check the Approved tab for **Accepted by Microsoft**, the PMO mailbox Sent Items, and the recipient inbox. Verify a non-PMO mailbox is outside the app's Exchange scope before approving real users.

The Graph `sendMail` success status means Microsoft accepted a send request. It does not prove that the recipient's inbox received the message. The delivery record distinguishes `accepted`, `failed`, `skipped`, and `uncertain`. Token acquisition failures and Graph throttling are retried; unknown send outcomes are not automatically retried to avoid duplicate messages. A PMO or Manager can explicitly resend a failed report from the report screen. Reconcile `uncertain` sends against Sent Items before taking further action.

## Account approval confirmation

When an Access Admin approves an account, the backend queues one confirmation email to the applicant's saved address, including their granted role. A Microsoft sign-in link appears when `PUBLIC_APP_URL` is reachable by the recipient. This works before the applicant joins a workspace. In approval-only mode, the confirmation waits for the selected Outlook Graph connection; SMTP does not substitute for that sender.

Approval remains valid if email is unavailable. The confirmation stays queued until Outlook is configured and the backend restarts. The Approved tab shows queued, accepted, failed, uncertain, and historical records with no email. A queued or accepted delivery does not prove inbox receipt; Microsoft Graph `202 Accepted` means only that Microsoft accepted the send request. Retrying an approval does not send a duplicate message.
The Access Admin can use **Retry email** after a definite failed send and a mailbox or permission fix. An `uncertain` outcome cannot be retried from the app until the PMO mailbox's Sent Items have been reconciled, to avoid sending duplicates.

## Later Outlook rollout

Setting `OUTLOOK_APPROVAL_ONLY=false` in a later, separate rollout can enable other task alerts and approved weekly report emails with the company mailbox sender. Outlook action intake additionally requires `OUTLOOK_INTAKE_ENABLED=true`, a dedicated `OUTLOOK_ACTION_FOLDER_ID`, and mailbox read access scoped in Exchange. No email creates a task until a PMO user reviews and confirms it. Teams activity alerts, Outlook calendar sync, and meeting scheduling remain future work.

When the company sender is connected and approval-only mode is off, immediate notifications wake the Outlook worker after their database transaction commits. The worker also checks the outbox every 10 seconds, so a separately running worker can pick up new items without an in-process signal. Major task alerts, assignments, decisions and escalations use this immediate path. Email preferences, active membership and current access are checked before delivery. Keep exactly one Outlook worker active for the shared database. Microsoft Graph acceptance is not a guarantee of inbox arrival.

To enable user alerts with the company mailbox, configure it as above, use `OUTLOOK_APPROVAL_ONLY=false`, keep `OUTLOOK_WORKER_ENABLED` unset or `true`, and restart the backend. Test with a non-sensitive task assignment and blocker notification in a test workspace before enabling production alerts. The default personal Outlook.com preview described above remains limited to approval confirmations and optionally new task assignments unless the explicit local pilot below is enabled.

## Local personal-account notification pilot

If your local workspace already has `start-latest-local.cjs`, stop the regular run and start it with `--outlook`. In a fresh Git checkout, follow the [Windows setup instructions](../../README.md#set-up-on-your-organization-pc-windows) and run `npm.cmd run dev` from the repository root with the settings below. Open `http://localhost:5173/login`. Use approved test accounts for inbox testing. Sign in as the Access Admin and select **Connect Outlook** to connect the sender once.

For a standard backend launch, set `OUTLOOK_PERSONAL_ENABLED=true`, `OUTLOOK_PERSONAL_FULL_DELIVERY=true`, `OUTLOOK_APPROVAL_ONLY=false`, `OUTLOOK_ENABLED=false`, `OUTLOOK_INTAKE_ENABLED=false`, and `OUTLOOK_WORKER_ENABLED=true` in the process environment or secure deployment configuration. Process variables take precedence over the backend env files. Keep the existing private 32-byte hex `OUTLOOK_PERSONAL_TOKEN_KEY`. This mode queues new addressed alerts and approved report PDFs for active, authorized recipients; it respects `emailImmediate=false`. Eligible mail waits in the outbox during a disconnect. Older notifications are never backfilled.

| Test account | Trigger to check in its inbox |
| --- | --- |
| Team Member | Assign a task to the account; confirm one of their project bookings. |
| Manager | Send an 80% budget alert on a project they manage; sign off a test workspace report. |
| PMO | Assign a governance action; sign off a test workspace report. |
| Leadership | Assign a leave review or send an 80% budget alert; sign off a test workspace report. |
| Access Admin | Submit a new test access request; verify the admin alert and that the applicant gets the decision after approval. |

Use a test workspace and mailbox addresses you control. An alert is tied to its workflow event; signing in does not send an email. Check the sender's Sent Items and each intended inbox.

When the broader PMO automation is disabled (`PMO_AUTOMATION_ENABLED=false`), the Outlook worker checks active assigned tasks hourly for due-today and overdue work. It creates one due-today alert per task and one overdue alert per task per ISO week, addressed to the current active assignee. Blocked, paused, on-hold, completed and inaccessible tasks are skipped. This scan does not release old PMO action follow-ups. A current overdue task can generate a new alert on the first scan; old notification records are never replayed.

Leave `PUBLIC_APP_URL` empty while the app only runs on this PC. Emails then omit task and report links and tell recipients to open the app on its configured computer. Set `PUBLIC_APP_URL` only after the app has a shared origin the recipients can reach. The encrypted sender token remains in `backend/.private/outlook-personal.json` on this PC; keep the same encryption key across restarts. Before enabling the organization mailbox later, turn off `OUTLOOK_PERSONAL_ENABLED` and `OUTLOOK_PERSONAL_FULL_DELIVERY`, configure the scoped company sender, and restart. Accepted deliveries are not replayed.

## Operational checks

- Run `npm run build` in `frontend`, then `node tests/test-outlook-worker.js` and `node tests/test-outlook-delivery.js` in `backend` before deployment.
- Verify a real mailbox send and the Exchange mailbox restriction in a test tenant. The repository cannot prove tenant permissions or inbox delivery.
- Monitor `external_deliveries` for `failed` and `uncertain` records. Reconcile unknown outcomes against Sent Items before manually resending. The `20261104_outlook_intake_copies` migration preserves existing intake suggestions and tracks message copies.
