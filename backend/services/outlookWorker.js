const { processDeliveries } = require('./externalDelivery');
const { syncActionInbox, intakeConfigured } = require('./outlookIntake');
const { config } = require('./outlookGraph');
const personal = require('./outlookPersonal');
const { realSmtpConfigured } = require('../utils/email');

let timer = null;
let running = false;
let lastIntake = 0;
let lastTaskScan = 0;
let wakeScheduled = false;
let wakeRequested = false;

function wakeOutlookWorker() {
  if (!timer) return;
  if (running) { wakeRequested = true; return; }
  if (wakeScheduled) return;
  wakeScheduled = true;
  setImmediate(() => {
    wakeScheduled = false;
    void tick();
  });
}

async function tick() {
  const settings = config();
  if (running || (!settings.approvalOnly && !settings.configured && !personal.config().enabled && !realSmtpConfigured())) return;
  running = true;
  try {
    if (process.env.NODE_ENV !== 'test' && process.env.PMO_AUTOMATION_ENABLED === 'false'
      && Date.now() - lastTaskScan >= 60 * 60000) {
      await require('./scheduledTaskAlerts').scanScheduledTaskAlerts();
      lastTaskScan = Date.now();
    }
    await processDeliveries();
    if (intakeConfigured() && Date.now() - lastIntake >= 5 * 60000) {
      const result = await syncActionInbox();
      lastIntake = result.more ? 0 : Date.now();
    }
  } catch (error) {
    console.error('[Outlook Worker]', error.message);
  } finally {
    running = false;
    if (wakeRequested) {
      wakeRequested = false;
      wakeOutlookWorker();
    }
  }
}

function startOutlookWorker() {
  const settings = config();
  if (timer || process.env.NODE_ENV === 'test' || process.env.OUTLOOK_WORKER_ENABLED === 'false'
    || (process.env.PMO_AUTOMATION_ENABLED === 'false' && process.env.OUTLOOK_WORKER_ENABLED !== 'true')
    || (!settings.approvalOnly && !settings.configured && !personal.config().enabled && !realSmtpConfigured())) return;
  timer = setInterval(() => void tick(), 10000);
  timer.unref();
  void tick();
}

module.exports = { tick, startOutlookWorker, wakeOutlookWorker };
