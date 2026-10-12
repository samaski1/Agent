const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { getMicrosoftConfig, microsoftConfigIssues } = require('../config/microsoft');

const appOrigin = process.env.APP_ORIGIN || process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173';
const issues = microsoftConfigIssues(getMicrosoftConfig(appOrigin));
if (issues.length) {
  console.error('Microsoft sign-in setup is incomplete:');
  for (const issue of issues) console.error(`- ${issue}`);
  process.exitCode = 1;
} else {
  console.log('Microsoft sign-in configuration is structurally ready. Verify the Entra registration and complete a live sign-in.');
}
