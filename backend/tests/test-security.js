// Every assertion uses disposable SQLite; no organization records or email are touched.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
delete process.env.PMO_TEST_DB_PATH;
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
process.env.UPLOADS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pmo-security-'));
const m = require('../models/index');
const { JWT_SECRET } = require('../middleware/auth');
const { app, mountRoutes } = require('../server');
let checks = 0;
const check = (condition, message) => { assert.ok(condition, message); checks++; };
async function main() {
  await m.sequelize.sync({ force: true });
  const password = 'SecureTest!2026';
  const password_hash = await bcrypt.hash(password, 4);
  for (const [id, role] of [['manager','manager'],['employee','user'],['peer','manager'],['outsider','manager'],['pmo','pmo']]) await m.User.create({ id, role, name: id, email: id + '@example.test', password_hash });
  await m.User.update({ request_note: 'Private access decision', entra_oid: 'internal-directory-id' }, { where: { id: 'employee' } });
  const workspace = await m.Workspace.create({ id: randomUUID(), name: 'Delivery', workspace_code: 'SAFE-TEST', created_by: 'manager' });
  const privateWorkspace = await m.Workspace.create({ id: randomUUID(), name: 'Private', workspace_code: 'PRIV-TEST', created_by: 'outsider' });
  for (const user_id of ['manager','employee','peer']) await m.WorkspaceMember.create({ workspace_id: workspace.id, user_id });
  await m.WorkspaceMember.create({ workspace_id: privateWorkspace.id, user_id: 'outsider' });
  await m.Project.create({ id: 'delivery', name: 'Delivery', code: 'D', status: 'Active', workspace_id: workspace.id });
  await m.Project.create({ id: 'private', name: 'Private', code: 'P', status: 'Active', workspace_id: privateWorkspace.id });
  const forecastSkill = await m.Skill.create({ name: 'Sample Forecast Skill' });
  await m.TaskType.create({ code: 'sample_forecast', label: 'Sample Forecast' });
  await m.Task.create({ id: 'task', projectId: 'delivery', title: 'Work', status: 'To Do', assigneeId: 'employee', progress: 0 });
  await m.ActivityRequest.create({ id: 'request', projectId: 'private', title: 'Private request', requestedBy: 'outsider' });
  mountRoutes();
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const token = id => jwt.sign({ id, passwordVersion: password_hash.slice(-16) }, JWT_SECRET, { expiresIn: '10m' });
  async function request(route, method = 'GET', body, user = 'manager', extra = {}) {
    const response = await fetch(base + route, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', ...(user ? { Authorization: 'Bearer ' + token(user) } : {}), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
    const isJson = response.headers.get('content-type')?.includes('application/json');
    let data;
    try { data = isJson ? await response.json() : await response.text(); } catch { data = null; }
    return { status: response.status, data, cookies: response.headers.getSetCookie() };
  }
  try {
    check((await request('/api/projects', 'GET', undefined, null, { 'X-User-Id': 'manager', 'X-User-Role': 'PMO' })).status === 401, 'Identity headers cannot impersonate a user');
    check((await request('/api/projects', 'GET', undefined, 'deleted')).status === 401, 'Deleted accounts cannot retain JWT access');
    for (const [route, method] of [['/api/ai/chat','POST'],['/api/sessions/manager','GET'],['/api/messages/private','GET'],['/api/upload','POST']]) check((await request(route, method, method === 'POST' ? {} : undefined, null)).status === 401, 'Authentication required: ' + route);
    check((await request('/api/account-requests','GET',undefined,null)).status === 404, 'Account requests route is cloaked as 404 for unauthenticated access');
    check((await request('/api/account-requests/id/approve','POST',{},null)).status === 404, 'Account requests approve is cloaked as 404 for unauthenticated access');
    check((await request('/api/auth/login','POST',{ email:'manager@example.test' },null)).status === 401, 'An email alone cannot create a session');
    check((await request('/api/auth/login','POST',{ email:'manager@example.test', password },null)).status === 200, 'Password sign-in still works');
    const { signUpRateKey } = require('../routes/sign-up');
    check(signUpRateKey({ ip:'127.0.0.1', headers:{ 'x-forwarded-for':'1.1.1.1' } }) === signUpRateKey({ ip:'127.0.0.1', headers:{ 'x-forwarded-for':'2.2.2.2' } }), 'Sign-up rate key ignores spoofed forwarding headers');
    const savedSmtp = Object.fromEntries(['SMTP_HOST','SMTP_SERVICE','SMTP_USER','SMTP_PASS'].map(key => [key, process.env[key]]));
    try {
      for (const key of Object.keys(savedSmtp)) delete process.env[key];
      const forgot = await request('/api/auth/forgot-password','POST',{ email:'manager@example.test' },null);
      check(forgot.status === 200 && !forgot.data.resetLink && !forgot.data.previewUrl, 'Password reset links are never returned to public callers');
      check(await m.PasswordResetToken.count() === 0, 'No undeliverable password reset token is created without a sender');
    } finally {
      for (const [key, value] of Object.entries(savedSmtp)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    const resetToken = 'isolated-reset-token';
    await m.PasswordResetToken.create({ id:'reset-test', userId:'manager', tokenHash:await require('../utils/token').hashToken(resetToken), expiresAt:new Date(Date.now() + 60_000) });
    const { rawToken: oldSession } = await require('../services/session').createSession('manager');
    check((await request('/api/auth/reset-password','POST',{ token:resetToken, newPassword:'short' },null)).status === 400, 'Reset rejects short passwords');
    check((await request('/api/projects','GET',undefined,null,{ Authorization:'Bearer '+oldSession })).status === 200, 'Pre-reset session is active');
    check((await request('/api/auth/reset-password','POST',{ token:resetToken, newPassword:'NewSecure!2026' },null)).status === 200, 'Valid reset changes the password');
    check((await request('/api/projects','GET',undefined,null,{ Authorization:'Bearer '+oldSession })).status === 401, 'Password reset revokes existing sessions');
    check((await request('/api/auth/reset-password','POST',{ token:resetToken, newPassword:'AnotherSecure!2026' },null)).status === 400, 'Reset token cannot be reused');
    check((await request('/api/auth/login','POST',{ email:'manager@example.test', password:'NewSecure!2026' },null)).status === 200, 'New password signs in');
    check((await request('/api/auth/login','POST',{ email:'manager@example.test', password },null)).status === 401, 'Old password no longer signs in');
    check((await request('/api/users/employee','PUT',{ role:'PMO' },'employee')).status === 400, 'Self profile updates cannot elevate roles');
    check((await m.User.findByPk('employee')).role === 'user', 'Rejected privilege updates do not change data');
    check((await request('/api/users')).data.every(user => user.id !== 'outsider' && !user.password_hash), 'Team directory is scoped and never includes hashes');
    check((await request('/api/users')).data.every(user => !Object.hasOwn(user, 'request_note') && !Object.hasOwn(user, 'entra_oid')), 'Team directory excludes access notes and identity provider IDs');
    check(!Object.hasOwn((await request('/api/users/employee')).data, 'request_note'), 'Direct profile lookup excludes private access notes');
    check((await request('/api/activity-requests')).data.length === 0, 'Activity requests do not leak across workspaces');
    check((await request('/api/activity-requests/request','PUT',{ status:'Approved' },'employee')).status !== 200, 'Members cannot approve private activity requests');
    await m.WorkspaceMember.create({ workspace_id: privateWorkspace.id, user_id: 'employee' });
    await m.WorkspaceMember.create({ workspace_id: privateWorkspace.id, user_id: 'peer' });
    const createdInvite = await request('/api/workspaces/' + workspace.id + '/invites', 'POST', { email:'employee@example.test' });
    check(createdInvite.status === 201, 'Manager can create a workspace invitation');
    const inviteToken = createdInvite.data.invite.token;
    const storedInvite = await m.WorkspaceInvite.findByPk(createdInvite.data.invite.id);
    check(storedInvite.token_hash === require('../services/inviteTokens').hashInviteToken(inviteToken) && storedInvite.token_hash !== inviteToken, 'Invitation bearer token is hashed at rest');
    check((await request('/api/workspaces/invites/accept','POST',{ token:inviteToken },'peer')).status === 403, 'Invitation cannot be accepted by a different email');
    check((await request('/api/workspaces/invites/accept','POST',{ token:inviteToken },'employee')).status === 200, 'Named recipient accepts invitation');
    check((await request('/api/workspaces/invites/accept','POST',{ token:inviteToken },'employee')).status !== 200, 'Accepted invitation cannot be replayed');
    const concurrentInvite = await request('/api/workspaces/' + workspace.id + '/invites', 'POST', { email:'employee@example.test' });
    const concurrentResults = await Promise.all([
      request('/api/workspaces/invites/accept','POST',{ token:concurrentInvite.data.invite.token },'employee'),
      request('/api/workspaces/invites/accept','POST',{ token:concurrentInvite.data.invite.token },'employee')
    ]);
    check(concurrentResults.filter(result => result.status === 200).length === 1, 'Only one concurrent invitation acceptance succeeds');
    const oldInvite = await m.WorkspaceInvite.create({ workspace_id:workspace.id, email:'peer@example.test', invited_by:'manager', token_hash:'legacy-invite-token', expires_at:new Date(Date.now()+60_000) });
    const tokenMigration = require('../migrations/20261105_workspace_invite_tokens');
    await tokenMigration.up(m.sequelize);
    check((await m.WorkspaceInvite.findByPk(oldInvite.id)).token_hash === require('../services/inviteTokens').hashInviteToken('legacy-invite-token'), 'Migration hashes existing invitation tokens');
    await tokenMigration.up(m.sequelize);
    check((await m.WorkspaceInvite.findByPk(oldInvite.id)).token_hash === require('../services/inviteTokens').hashInviteToken('legacy-invite-token'), 'Invitation migration is safe to repeat');
    const scopedRequests = await request('/api/activity-requests?workspaceId=' + workspace.id, 'GET', undefined, 'peer');
    check(scopedRequests.status === 200 && !scopedRequests.data.some(item => item.id === 'request'), 'Selected workspace excludes activity requests from another accessible workspace');
    const privateNotice = await m.Notification.create({ id: 'private-workspace-notice', workspace_id: privateWorkspace.id, recipientId: 'peer', title: 'Private workspace update' });
    check(!(await request('/api/notifications?workspaceId=' + workspace.id, 'GET', undefined, 'peer')).data.some(item => item.id === privateNotice.id), 'Selected workspace excludes notifications from another accessible workspace');
    check((await request('/api/notifications?workspaceId=' + privateWorkspace.id, 'GET', undefined, 'peer')).data.some(item => item.id === privateNotice.id), 'Notification remains visible in its own workspace');
    await m.DailyPlanItem.create({ id: 'private-checklist', userId: 'employee', workspaceId: privateWorkspace.id, title: 'Private checklist' });
    await m.DailyPlanItem.create({ id: 'delivery-checklist', userId: 'employee', workspaceId: workspace.id, title: 'Delivery checklist' });
    const teamChecklist = await request('/api/daily-plan?userId=employee&workspaceId=' + workspace.id, 'GET', undefined, 'manager');
    check(teamChecklist.status === 200 && teamChecklist.data.some(item => item.id === 'delivery-checklist') && !teamChecklist.data.some(item => item.id === 'private-checklist'), 'Manager cannot see a coworker checklist from another workspace');
    check((await request('/api/daily-plan/private-checklist?workspaceId=' + workspace.id, 'PUT', { title: 'Changed' }, 'employee')).status === 404, 'Checklist edits cannot cross the selected workspace');
    await m.DailyPlanItem.create({ id: 'unassigned-checklist', userId: 'employee', title: 'Older personal item' });
    check((await request('/api/daily-plan/unassigned', 'GET', undefined, 'employee')).data.some(item => item.id === 'unassigned-checklist'), 'Only the owner can review older unassigned checklist items');
    check(!(await request('/api/daily-plan/unassigned', 'GET', undefined, 'manager')).data.some(item => item.id === 'unassigned-checklist'), 'Manager cannot browse another person’s unassigned checklist items');
    check((await request('/api/daily-plan/unassigned-checklist/assign-workspace', 'POST', { workspaceId: privateWorkspace.id }, 'employee')).status === 200, 'Owner can assign an older checklist item to an accessible workspace');
    check(!(await request('/api/daily-plan?workspaceId=' + workspace.id, 'GET', undefined, 'employee')).data.some(item => item.id === 'unassigned-checklist'), 'Reassigned checklist item stays out of other workspaces');
    await m.AuditLog.create({ id: 'private-user-audit', actionType: 'UPDATE_CAPACITY', userId: 'outsider', entity: 'User (employee)', detail: 'Private workspace unavailable dates' });
    check(!(await request('/api/audit-logs?workspaceId=' + workspace.id, 'GET', undefined, 'manager')).data.some(item => item.id === 'private-user-audit'), 'Coworker user audit entries cannot leak from another workspace');
    const teammateProfile = (await request('/api/users/manager', 'GET', undefined, 'employee')).data;
    check(!Object.hasOwn(teammateProfile, 'workload') && !Object.hasOwn(teammateProfile, 'unavailableDates') && !Object.hasOwn(teammateProfile, 'weeklyCapacityHours'), 'User role cannot read coworker capacity and leave fields');
    const forecastStart = new Date().toISOString().slice(0, 10);
    const forecastDue = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const sampleForecast = await request(`/api/workspaces/${workspace.id}/task-suggestions`, 'POST', { project_id:'delivery', task_type:'sample_forecast', primary_skill_id:forecastSkill.id, required_skill_ids:[], complexity:'Medium', priority:'Medium', start_date:forecastStart, due_date:forecastDue, estimated_hours:40 });
    check(sampleForecast.status === 200 && sampleForecast.data.forecast.sample_data === true && sampleForecast.data.forecast.weeks[0].status === 'Shown', 'A skill without recorded history shows a labeled sample forecast');
    check(await m.TimeEntry.count() === 0 && await m.OrgLeave.count() === 0, 'Sample forecast does not write illustrative time or leave records');
    check((await request('/api/notifications','POST',{ projectId:'delivery', title:'Forbidden' },'employee')).status === 403, 'Members cannot post notifications directly');
    const activity = await request('/api/activity-requests','POST',{ id:'request-member', projectId:'delivery', title:'Extra work' },'employee');
    check(activity.status === 201 && activity.data.requestedBy === 'employee', 'A member can submit an activity request');
    const activityNotices = await m.Notification.findAll({ where: { projectId:'delivery', title:'New Activity Request' } });
    check(activityNotices.length === 2 && activityNotices.every(notice => ['manager','peer'].includes(notice.recipientId)), 'Submitting an activity request notifies only workspace approvers');
    check((await request('/api/notifications','GET',undefined,'manager')).data.some(notice => notice.id === activityNotices[0].id), 'An approver receives the request notification');
    check((await request('/api/activity-requests/request-member','PUT',{ status:'Approved' },'manager')).status === 200, 'Manager can decide a member request');
    check((await request('/api/notifications','GET',undefined,'employee')).data.some(notice => notice.title === 'Activity request approved' && notice.recipientId === 'employee'), 'Requester receives the decision in their own inbox');
    check(!(await request('/api/notifications','GET',undefined,'peer')).data.some(notice => notice.title === 'Activity request approved'), 'Other approvers do not see a private decision');
    const reminder = await request('/api/notifications','POST',{ workspace_id:workspace.id, recipientId:'employee', type:'reminder', title:'Follow up', message:'Please update progress' });
    check(reminder.status === 201 && reminder.data.recipientId === 'employee' && reminder.data.senderId === 'manager', 'Manual reminders preserve the intended recipient and signed-in sender');
    check((await request('/api/notifications', 'GET', undefined, 'employee')).data.some(item => item.id === reminder.data.id), 'The recipient receives the reminder');
    check(!(await request('/api/notifications', 'GET', undefined, 'peer')).data.some(item => item.id === reminder.data.id), 'Another manager cannot read a private reminder');
    check((await request('/api/notifications/'+reminder.data.id+'/read','PUT',{},'peer')).status === 404, 'Private direct notification IDs stay inaccessible');
    check((await request('/api/notifications','POST',{ projectId:'delivery', recipientId:'outsider', title:'Invalid' })).status === 400, 'Recipients must belong to the workspace');
    check((await request('/api/notifications','POST',{ recipientId:'employee', title:'Unscoped' })).status === 400, 'Unscoped reminders cannot be misrouted');
    const broadcast = await m.Notification.create({ id:'broadcast', projectId:'delivery', title:'Update' });
    await request('/api/notifications/broadcast','DELETE');
    check((await request('/api/notifications','GET',undefined,'employee')).data.some(item => item.id === broadcast.id), 'Dismissing a broadcast does not delete it for other users');
    check((await request('/api/meetings','POST',{ workspace_id:workspace.id, subject:'Review', date:'2026-10-12', startTime:'11:00', endTime:'12:00' })).status === 201, 'Calendar time format matches the server');
    const project = await request('/api/projects','POST',{ name:'New delivery', workspace_id:workspace.id, budget:0, milestones:[{ title:'Kickoff', dueDate:'2026-10-12' }] });
    check(project.status === 201 && Number(project.data.budget) === 0 && project.data.milestones.length === 1, 'Zero budgets and kickoff milestones are persisted');
    const alternative = await request('/api/workspaces/'+workspace.id+'/projects','POST',{ name:'Alternative', budget:-1 });
    check(alternative.status === 400, 'Both project creation endpoints enforce the same validation');
    const originalAudit = m.AuditLog.create;
    m.AuditLog.create = async () => { throw new Error('Simulated audit outage'); };
    try { check((await request('/api/tasks/task','PUT',{ progress:40 })).status === 500, 'A task audit failure returns an error'); }
    finally { m.AuditLog.create = originalAudit; }
    check((await m.Task.findByPk('task')).progress === 0, 'Task changes roll back when audit fails');
    await request('/api/sessions','POST',{ id:'own-session', title:'Own chat', userId:'manager' });
    check((await request('/api/messages/own-session','GET',undefined,'peer')).status === 403, 'Chats are private to their owner');
    check((await request('/api/sessions/own-session','DELETE',undefined,'peer')).status === 403, 'Another account cannot delete a chat');
    const ownMessage = await request('/api/messages', 'POST', { id:'private-message-id', sessionId:'own-session', sender:'user', text:'Private text' });
    check(ownMessage.status === 201, 'Owner can save a chat message');
    await request('/api/sessions','POST',{ id:'peer-session', title:'Peer chat' },'peer');
    const collision = await request('/api/messages','POST',{ id:'private-message-id', sessionId:'peer-session', sender:'user', text:'Guess' },'peer');
    check(collision.status === 409 && !JSON.stringify(collision.data).includes('Private text'), 'Message ID collision cannot disclose another chat');
    const form = new FormData(); form.set('file', new Blob(['Delivery evidence'],{ type:'text/plain' }), 'evidence.txt');
    const uploadedResponse = await fetch(base+'/api/upload',{ method:'POST', headers:{ Authorization:'Bearer '+token('manager') }, body:form });
    const uploaded = await uploadedResponse.json();
    check(uploadedResponse.status === 200, 'Authenticated attachment upload works');
    const storedUpload = await m.Upload.unscoped().findByPk(uploaded.url.split('/').pop());
    check(storedUpload.content.toString() === 'Delivery evidence', 'Attachment bytes are persisted in the database');
    const download = await fetch(base + uploaded.url, { headers: { Authorization: 'Bearer ' + token('manager') } });
    check(download.status === 200 && await download.text() === 'Delivery evidence', 'Authenticated downloads read database bytes');
    check((await fetch(base+uploaded.url)).status === 401, 'Uploaded attachments are never public');
    check((await fetch(base+uploaded.url,{headers:{Authorization:'Bearer '+token('peer')}})).status === 403, 'Private attachments cannot be guessed by another account');
    const doc = await request('/api/documents','POST',{ projectId:'delivery', name:'Evidence', filePath:uploaded.url });
    check(doc.status === 201 && doc.data.versions.length === 1, 'Document and first version are recorded together');
    m.AuditLog.create = async () => { throw new Error('Simulated audit outage'); };
    try { check((await request('/api/documents/'+doc.data.id+'/version','POST',{ filePath:uploaded.url })).status === 500, 'Document audit failure returns an error'); }
    finally { m.AuditLog.create = originalAudit; }
    check((await m.Document.findByPk(doc.data.id)).version === 1 && await m.DocumentVersion.count({where:{documentId:doc.data.id}}) === 1, 'Document version and audit failure roll back together');
    const blocked = new FormData(); blocked.set('file',new Blob(['<script>bad</script>']),'payload.html');
    check((await fetch(base+'/api/upload',{method:'POST',headers:{Authorization:'Bearer '+token('manager')},body:blocked})).status === 400, 'Executable uploads are rejected');
    for (const template of ['Blank Workspace', 'Client Engagement', 'Internal Initiative', 'Compliance Project']) {
      const created = await request('/api/workspaces', 'POST', { name: 'Workspace test ' + template, template });
      check(created.status === 201 && !!created.data.workspace_code, 'Workspace creation works: ' + template);
      const id = created.data.id;
      check(!!await m.WorkspaceMember.findOne({ where: { workspace_id: id, user_id: 'manager', status: 'active' } }), 'Workspace creator is enrolled');
      check((await request('/api/workspaces/' + id)).status === 200, 'Created workspace detail can be opened');
      check((await request('/api/workspaces/' + id, 'GET', undefined, 'outsider')).status === 403, 'Created workspace stays private');
      if (template !== 'Blank Workspace') {
        const project = await m.Project.findOne({ where: { workspace_id: id } });
        check(!!project && await m.Milestone.count({ where: { projectId: project.id } }) === 2, 'Starter project and milestones persist');
      }
    }
    check((await request('/api/users/employee', 'PUT', { notificationPreferences: { escalations: false } }, 'employee')).status === 200, 'Notification preferences save on the server');
    check((await request('/api/auth/me', 'GET', undefined, 'employee')).data.notificationPreferences.escalations === false, 'Notification preferences survive session reload');
    check((await request('/api/users/employee', 'PUT', { notificationPreferences: { ccb: false } }, 'employee')).data.notificationPreferences.escalations === false, 'Partial preference updates preserve previous settings');
    await m.Notification.create({ id:'required-approval-decision', type:'change_request', title:'Your change was approved', workspace_id:workspace.id, recipientId:'employee' });
    check((await request('/api/notifications', 'GET', undefined, 'employee')).data.some(item => item.id === 'required-approval-decision'), 'Muted popups do not hide approval decisions from the inbox');
    check((await request('/api/users/employee', 'PUT', { notificationPreferences: { escalations: 'false' } }, 'employee')).status === 400, 'Preference types are validated');
    check((await request('/api/users/employee', 'PUT', { notificationPreferences: { overdue: false } }, 'manager')).status === 400, 'Another user cannot change personal notification preferences');
    const savedNodeEnv = process.env.NODE_ENV;
    const savedDevLogin = process.env.DEV_LOGIN_ENABLED;
    const savedQuickLogin = process.env.ENABLE_LOCAL_QUICK_LOGIN;
    try {
      await m.User.create({
        id: 'local-access-admin',
        name: 'Local Access Administrator',
        email: 'local.access.admin@example.test',
        status: 'active',
        role: 'access_admin',
        is_access_approver: true
      });
      process.env.NODE_ENV = 'production';
      check((await request('/auth/dev-login?role=user', 'GET', undefined, null)).status === 404, 'Dev quick login is disabled (404) in production');
      check((await request('/auth/dev-admin-login', 'GET', undefined, null)).status === 404, 'Local admin login is disabled (404) in production');
      process.env.NODE_ENV = 'development';
      process.env.DEV_LOGIN_ENABLED = 'true';
      const devRes = await request('/auth/dev-login?role=user', 'GET', undefined, null);
      check(devRes.status === 200 || devRes.status === 302, 'Dev quick access operates in development');
      check(!devRes.data?.token, 'Development quick access does not expose its session token to browser JavaScript');
      const passwordRes = await request('/auth/login','POST',{ email:'employee@example.test', password },null);
      check(passwordRes.status === 200 && !passwordRes.data?.token, 'Password sign-in keeps the session token in its HttpOnly cookie');
      check((await request('/auth/login', 'POST', { email: 'sachin.maski@gmail.com' }, null)).status === 401, 'Passwordless email login is disabled even while explicit development quick access is enabled');
      check((await request('/auth/login', 'POST', { email: 123, password }, null)).status === 400, 'Malformed email does not crash login');
      check((await request('/auth/login', 'POST', { email: 'manager@example.test', password: {} }, null)).status === 400, 'Malformed password does not crash login');
      const adminRes = await request('/auth/dev-admin-login', 'GET', undefined, null);
      check(adminRes.status === 302, 'Dedicated local admin login operates in development');
      check(await m.AuthSession.count({ where: { user_id: 'local-access-admin' } }) === 1, 'Local admin login creates a server-backed session for the designated approver');
      const adminCookie = adminRes.cookies.find(cookie => cookie.startsWith('pmo_admin_session='))?.split(';')[0];
      const userCookie = devRes.cookies.find(cookie => cookie.startsWith('pmo_session='))?.split(';')[0];
      check(Boolean(adminCookie && userCookie), 'Admin and standard sign-in use separate cookies');
      check((await fetch(base + '/api/auth/admin/me', { headers: { Cookie: userCookie } })).status === 404, 'Standard session cannot open the admin portal');
      check((await fetch(base + '/api/me', { headers: { Cookie: adminCookie } })).status === 401, 'Admin session does not sign in to the standard app');
      const combinedCookies = `${adminCookie}; ${userCookie}`;
      const adminProfile = await fetch(base + '/api/auth/admin/me', { headers: { Cookie: combinedCookies } });
      const userProfile = await fetch(base + '/api/me', { headers: { Cookie: combinedCookies } });
      check(adminProfile.status === 200 && (await adminProfile.json()).id === 'local-access-admin', 'Admin portal keeps its account when a standard user signs in');
      check(userProfile.status === 200 && (await userProfile.json()).role === 'user', 'Standard app keeps its user when admin signs in');
      const adminQueue = await fetch(base + '/api/account-requests?status=pending', { headers: { Cookie: combinedCookies } });
      check(adminQueue.status === 200, 'Admin request list uses the admin session when both cookies exist');
      const adminLogout = await fetch(base + '/api/auth/admin/logout', { method: 'POST', headers: { Cookie: combinedCookies } });
      check(adminLogout.status === 200, 'Admin logout succeeds with its separate session');
      check((await fetch(base + '/api/me', { headers: { Cookie: combinedCookies } })).status === 200, 'Admin logout does not revoke the standard user session');
      check((await fetch(base + '/api/auth/admin/me', { headers: { Cookie: combinedCookies } })).status === 404, 'Admin logout revokes only the admin session');
      process.env.DEV_LOGIN_ENABLED = 'false';
      process.env.ENABLE_LOCAL_QUICK_LOGIN = 'false';
      check((await request('/auth/dev-login?role=user', 'GET', undefined, null)).status === 404, 'Dev quick login returns 404 when DEV_LOGIN_ENABLED is false');
      check((await request('/auth/dev-admin-login', 'GET', undefined, null)).status === 404, 'Local admin login returns 404 when local access is disabled');
    } finally {
      process.env.NODE_ENV = savedNodeEnv;
      if (savedDevLogin === undefined) delete process.env.DEV_LOGIN_ENABLED; else process.env.DEV_LOGIN_ENABLED = savedDevLogin;
      if (savedQuickLogin === undefined) delete process.env.ENABLE_LOCAL_QUICK_LOGIN; else process.env.ENABLE_LOCAL_QUICK_LOGIN = savedQuickLogin;
    }
    const oversightProject = await request('/api/projects', 'POST', { name: 'PMO oversight', workspace_id: workspace.id, managerId: null, pmoId: null, teamIds: [] }, 'pmo');
    check(oversightProject.status === 201, 'PMO can create a project without being enrolled in its workspace');
    check(oversightProject.data.pmoId === null && !oversightProject.data.teamIds.includes('pmo'), 'Nonmember PMO is not silently assigned to project ownership or team');
    check(!await m.WorkspaceMember.findOne({ where: { workspace_id: workspace.id, user_id: 'pmo' } }), 'Project creation does not silently enroll a PMO into another workspace');
    const pmoOwnedProject = await request('/api/projects', 'POST', { name: 'PMO owned', workspace_id: workspace.id, pmoId: 'pmo' }, 'pmo');
    check(pmoOwnedProject.status === 201 && pmoOwnedProject.data.pmoId === 'pmo', 'A PMO may explicitly claim project ownership');
    check(!!await m.WorkspaceMember.findOne({ where: { workspace_id: workspace.id, user_id: 'pmo', status: 'active' } }), 'Claiming PMO ownership enrolls the PMO in the workspace');
    check((await request('/api/projects', 'GET', undefined, 'pmo')).data.every(project => !Object.hasOwn(project, 'budget') && !Object.hasOwn(project, 'spent')), 'PMO project responses omit financial fields');
    check((await request('/api/budget', 'GET', undefined, 'pmo')).status === 403, 'PMO cannot read the budget API');
    check((await request('/api/projects', 'POST', { name: 'Invalid owner', workspace_id: workspace.id, managerId: 'outsider' }, 'pmo')).status === 400, 'Other nonmember project assignments still fail validation');
    await m.Project.update({ managerId: 'manager' }, { where: { id: 'delivery' } });
    check((await request('/api/budget/delivery', 'PUT', { spent: 200 })).status === 400, 'Manual spent changes are retired');
    const budgetSave = await request('/api/budget/delivery', 'PUT', { total: 1000, monthlyBurn: 50, categories: { development: 1000 } });
    check(budgetSave.status === 200 && Number(budgetSave.data.total) === 1000, 'Assigned manager can save a missing budget ledger');
    const memberProjects = await request('/api/workspaces/' + workspace.id + '/projects', 'GET', undefined, 'employee');
    const memberProject = await request('/api/workspaces/' + workspace.id + '/projects/delivery', 'GET', undefined, 'employee');
    const memberReport = await request('/api/workspaces/' + workspace.id + '/reports', 'GET', undefined, 'employee');
    const pmoPortfolio = await request('/api/workspaces/pmo/portfolio', 'GET', undefined, 'pmo');
    const pmoProject = await request('/api/workspaces/' + workspace.id + '/projects/delivery', 'GET', undefined, 'pmo');
    const pmoReport = await request('/api/workspaces/' + workspace.id + '/reports', 'GET', undefined, 'pmo');
    check(memberProjects.status === 200 && memberProjects.data.every(project => !Object.hasOwn(project, 'budget') && !Object.hasOwn(project, 'spent')), 'Workspace project lists hide financial fields from team members');
    check(memberProject.status === 200 && !Object.hasOwn(memberProject.data, 'budget') && !Object.hasOwn(memberProject.data, 'spent'), 'Workspace project details hide financial fields from team members');
    check(memberReport.status === 200 && !Object.hasOwn(memberReport.data, 'totalBudget') && !Object.hasOwn(memberReport.data, 'totalSpent'), 'Workspace reports hide financial totals from team members');
    check(pmoPortfolio.status === 200 && pmoPortfolio.data.every(workspace => !Object.hasOwn(workspace, 'totalBudget')), 'PMO portfolio omits financial totals');
    check(pmoProject.status === 200 && !Object.hasOwn(pmoProject.data, 'budget') && !Object.hasOwn(pmoProject.data, 'spent'), 'PMO project detail omits financial fields');
    check(pmoReport.status === 200 && !Object.hasOwn(pmoReport.data, 'totalBudget'), 'PMO reports omit financial totals');
    check(Object.hasOwn((await request('/api/workspaces/' + workspace.id + '/reports', 'GET', undefined, 'manager')).data, 'totalBudget'), 'Authorized manager retains financial report access');
    check(Number((await m.Project.findByPk('delivery')).spent || 0) === 0, 'Budget updates preserve historical manual spend');
    check((await request('/api/budget/delivery', 'PUT', { total: 300 }, 'peer')).status === 403, 'A peer manager cannot change another managers budget');
    check((await request('/api/projects/delivery', 'PUT', { budget: 300 }, 'peer')).status === 403, 'A peer manager cannot change another managers budget through project editing');
    check((await request('/api/projects/delivery', 'PUT', { managerId: 'peer' }, 'peer')).status === 403, 'A peer manager cannot assign another managers project to themselves');
    const peerOperationalUpdate = await request('/api/projects/delivery', 'PUT', { description: 'Peer delivery update' }, 'peer');
    check(peerOperationalUpdate.status === 200 && !Object.hasOwn(peerOperationalUpdate.data, 'budget') && !Object.hasOwn(peerOperationalUpdate.data, 'spent'), 'Peer managers can update delivery fields without seeing project finances');
    check((await m.Project.findByPk('delivery')).managerId === 'manager', 'Rejected peer reassignment preserves the project manager');
    check((await request('/api/budget/delivery', 'PUT', { monthlyBurn: -1 })).status === 400, 'Negative monthly burn is rejected');
    check((await request('/api/budget/delivery', 'PUT', { spent: 300 }, 'pmo')).status === 403, 'PMO cannot change financial records');
    check([400, 403].includes((await request('/api/budget/delivery', 'PUT', { projectId: 'private' }, 'manager')).status), 'Budget updates cannot replace project identity');
    await m.Project.update({ baselineCapturedAt: new Date() }, { where: { id: 'delivery' } });
    check((await request('/api/budget/delivery', 'PUT', { total: 1200 }, 'manager')).status === 409, 'Approved budget increases require Change Control');
    check((await request('/api/budget/delivery', 'PUT', { spent: 300 }, 'manager')).status === 400, 'Baseline protection does not revive manual spend editing');
    check((await request('/api/projects/delivery', 'PUT', { spent: 400 })).status === 400, 'Project editing cannot change manual spend');
    check(Number((await m.BudgetAllocation.findOne({ where: { projectId: 'delivery' } })).spent || 0) === 0, 'Legacy spend stays unchanged');
    const originalBudgetAudit = m.AuditLog.create;
    m.AuditLog.create = async () => { throw new Error('Simulated budget audit failure'); };
    try { check((await request('/api/budget/delivery', 'PUT', { monthlyBurn: 80 }, 'manager')).status === 500, 'An audit failure rejects the budget save'); }
    finally { m.AuditLog.create = originalBudgetAudit; }
    check(Number((await m.Project.findByPk('delivery')).spent || 0) === 0 && Number((await m.BudgetAllocation.findOne({ where: { projectId: 'delivery' } })).monthlyBurn) === 50, 'Failed saves roll back the ledger');
    check((await request('/api/projects/delivery', 'PUT', { progress: 35 }, 'pmo')).status === 200, 'PMO can manually set project progress');
    check((await request('/api/projects/delivery', 'PUT', { progress: 60 })).status === 200, 'Manager can manually set project progress');
    check((await request('/api/projects/delivery')).data.progress === 60, 'Saved progress survives a fresh API read');
    check((await request('/api/projects/delivery', 'PUT', { progress: 90 }, 'employee')).status === 403, 'Team members cannot change project progress');
    for (const progress of [-1, 101, null, '', true, 12.5]) check((await request('/api/projects/delivery', 'PUT', { progress }, 'pmo')).status === 400, 'Invalid manual progress rejected');
    check((await request('/api/projects/private', 'PUT', { progress: 80 })).status === 403, 'Project progress updates retain workspace access checks');
    const projectAudit = m.AuditLog.create; m.AuditLog.create = async () => { throw new Error('Simulated progress audit failure'); };
    try { check((await request('/api/projects/delivery', 'PUT', { progress: 70 }, 'pmo')).status === 500, 'Failed audit rejects manual progress change'); }
    finally { m.AuditLog.create = projectAudit; }
    check((await m.Project.findByPk('delivery')).progress === 60, 'Failed progress save rolls back to previous percentage');
    await m.Task.create({ id: 'completed-workspace-task', projectId: 'delivery', title: 'Finished', status: 'Completed' });
    const completionList = await request('/api/workspaces/' + workspace.id + '/projects', 'GET', undefined, 'employee');
    const completionReport = await request('/api/workspaces/' + workspace.id + '/reports', 'GET', undefined, 'employee');
    check(completionList.data.find(project => project.id === 'delivery').completedTaskCount === 1, 'Workspace project count recognizes Completed tasks');
    check(completionReport.data.completedTasks === 1, 'Workspace report recognizes Completed tasks');
    check((await require('../services/schema').schemaDrift()).length === 0, 'The isolated schema matches every model');
    console.log('PASS: ' + checks + ' server security and data integrity assertions.');
  } finally {
    await new Promise(resolve => server.close(resolve)); await m.sequelize.close();
    // Only remove the exact temporary directory created above.
    if (process.env.UPLOADS_DIR.startsWith(path.join(os.tmpdir(),'pmo-security-'))) fs.rmSync(process.env.UPLOADS_DIR,{recursive:true,force:true});
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
