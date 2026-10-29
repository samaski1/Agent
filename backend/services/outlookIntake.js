const { createHash, randomUUID } = require('crypto');
const { OutlookIntake, OutlookIntakeCopy, OutlookSyncState } = require('../models/index');
const graph = require('./outlookGraph');

const SYNC_ID = 'pmo-action-intake';
const intakeConfigured = () => graph.config().configured && !graph.config().approvalOnly
  && process.env.OUTLOOK_INTAKE_ENABLED === 'true' && Boolean(process.env.OUTLOOK_ACTION_FOLDER_ID);

async function syncActionInbox() {
  if (!intakeConfigured()) return { disabled: true };
  const mailbox = graph.config().mailbox;
  const folder = process.env.OUTLOOK_ACTION_FOLDER_ID;
  const [state] = await OutlookSyncState.findOrCreate({ where: { id: SYNC_ID }, defaults: {
    id: SYNC_ID, mailbox, folder, startedAt: new Date() } });
  if (state.mailbox !== mailbox || state.folder !== folder) throw new Error('Outlook intake mailbox or folder changed; reset its cursor explicitly.');
  const path = state.deltaLink || `/v1.0/users/${encodeURIComponent(mailbox)}/mailFolders/${encodeURIComponent(folder)}/messages/delta?$select=id,internetMessageId,subject,from,receivedDateTime,bodyPreview,webLink`;
  const page = await graph.mailDelta(path);
  let created = 0;
  for (const message of page.value || []) {
    if (!message.id) continue;
    const graphKey = createHash('sha256').update(`${mailbox}\0${message.id}`).digest('hex');
    if (message['@removed']) {
      const copy = await OutlookIntakeCopy.findByPk(graphKey);
      if (copy?.active) {
        await copy.update({ active: false });
        const remaining = await OutlookIntakeCopy.count({ where: { intakeId: copy.intakeId, active: true } });
        if (!remaining) await OutlookIntake.update({ status: 'withdrawn' }, { where: { id: copy.intakeId, status: 'pending' } });
      }
      continue;
    }
    if (!message.receivedDateTime || new Date(message.receivedDateTime) < new Date(state.startedAt)) continue;
    const sender = String(message.from?.emailAddress?.address || '').toLowerCase();
    if (!sender || sender === mailbox) continue;
    const internetMessageId = String(message.internetMessageId || '').trim();
    const messageKey = createHash('sha256').update(`${mailbox}\0${sender}\0${internetMessageId || message.id}`).digest('hex');
    let record = internetMessageId ? await OutlookIntake.findOne({ where: { mailbox, sender, internetMessageId } }) : null;
    let inserted = false;
    if (!record) [record, inserted] = await OutlookIntake.findOrCreate({ where: { messageKey }, defaults: {
      id: randomUUID(), mailbox, graphId: message.id, messageKey,
      internetMessageId: internetMessageId || null, sender: sender.slice(0, 255),
      subject: String(message.subject || '(No subject)').slice(0, 500),
      snippet: String(message.bodyPreview || '').replace(/\s+/g, ' ').slice(0, 2000),
      webLink: typeof message.webLink === 'string' && message.webLink.startsWith('https://outlook.') ? message.webLink : null,
      receivedAt: new Date(message.receivedDateTime), status: 'pending'
    } });
    const [copy] = await OutlookIntakeCopy.findOrCreate({ where: { graphKey }, defaults: {
      graphKey, intakeId: record.id, mailbox, graphId: message.id, active: true } });
    if (!copy.active) await copy.update({ active: true });
    if (record.status === 'withdrawn') await record.update({ status: 'pending' });
    if (inserted) created++;
  }
  const cursor = page['@odata.nextLink'] || page['@odata.deltaLink'];
  if (!cursor || !cursor.startsWith('https://graph.microsoft.com/v1.0/')) throw new Error('Microsoft Graph returned an invalid mail cursor.');
  await state.update({ deltaLink: cursor });
  return { created, more: Boolean(page['@odata.nextLink']) };
}

module.exports = { syncActionInbox, intakeConfigured };
