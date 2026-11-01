const assert = require('node:assert/strict');

function stub(path, exports) {
  const filename = require.resolve(path);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
}

let releaseFirst;
let enterFirst;
const firstStarted = new Promise(resolve => { enterFirst = resolve; });
const firstCanFinish = new Promise(resolve => { releaseFirst = resolve; });
let passes = 0;

stub('../services/externalDelivery', { processDeliveries: async () => {
  passes++;
  if (passes === 1) {
    enterFirst();
    await firstCanFinish;
  }
} });
stub('../services/outlookIntake', { syncActionInbox: async () => ({ more: false }), intakeConfigured: () => false });
stub('../services/outlookGraph', { config: () => ({ approvalOnly: true, configured: false }) });
stub('../services/outlookPersonal', { config: () => ({ enabled: true, fullDelivery: true, connected: true }) });
stub('../utils/email', { realSmtpConfigured: () => false });

const { startOutlookWorker, wakeOutlookWorker } = require('../services/outlookWorker');

async function waitForPasses(expected) {
  const deadline = Date.now() + 1000;
  while (passes < expected && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(passes, expected);
}

async function main() {
  startOutlookWorker();
  await firstStarted;
  wakeOutlookWorker();
  wakeOutlookWorker();
  releaseFirst();
  await waitForPasses(2);
  wakeOutlookWorker();
  wakeOutlookWorker();
  await waitForPasses(3);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(passes, 3, 'Duplicate wake signals are coalesced');
  console.log('Outlook worker immediate wake checks passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
