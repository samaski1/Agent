const { processDeliveries } = require('./externalDelivery');
const { syncActionInbox, intakeConfigured } = require('./outlookIntake');
const { config } = require('./outlookGraph');
const { realSmtpConfigured } = require('../utils/email');

let timer = null;
let running = false;
let lastIntake = 0;

async function tick() {
  const settings = config();
  if (running || (!settings.approvalOnly && !settings.configured && !realSmtpConfigured())) return;
  running = true;
  try {
    await processDeliveries();
    if (intakeConfigured() && Date.now() - lastIntake >= 5 * 60000) {
      const result = await syncActionInbox();
      lastIntake = result.more ? 0 : Date.now();
    }
  } catch (error) {
    console.error('[Outlook Worker]', error.message);
  } finally { running = false; }
}

function startOutlookWorker() {
  const settings = config();
  if (timer || process.env.NODE_ENV === 'test' || process.env.OUTLOOK_WORKER_ENABLED === 'false'
    || (process.env.PMO_AUTOMATION_ENABLED === 'false' && process.env.OUTLOOK_WORKER_ENABLED !== 'true')
    || (!settings.approvalOnly && !settings.configured && !realSmtpConfigured())) return;
  void tick();
  timer = setInterval(() => void tick(), 60000);
  timer.unref();
}

module.exports = { tick, startOutlookWorker };
