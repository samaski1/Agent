const assert = require('node:assert/strict');
const { getMicrosoftConfig, microsoftConfigIssues } = require('../config/microsoft');

const origin = 'http://localhost:5173';
const tenant = '01234567-89ab-4cde-8fab-0123456789ab';
const client = 'abcdef01-2345-4678-9abc-def012345678';
const valid = getMicrosoftConfig(origin, {
  NODE_ENV: 'development',
  MICROSOFT_TENANT_ID: tenant,
  MICROSOFT_CLIENT_ID: client,
  MICROSOFT_CLIENT_SECRET: 'server-only-test-secret',
  MICROSOFT_REDIRECT_URI: `${origin}/auth/microsoft/callback`
});

assert.deepEqual(microsoftConfigIssues(valid), []);
assert.ok(microsoftConfigIssues({ ...valid, tenantId: 'common' }).some(issue => issue.includes('TENANT_ID')));
assert.ok(microsoftConfigIssues({ ...valid, clientSecret: '' }).some(issue => issue.includes('CLIENT_SECRET')));
assert.ok(microsoftConfigIssues({ ...valid, redirectUri: `${origin}/redirect.html` }).some(issue => issue.includes('REDIRECT_URI')));
assert.ok(microsoftConfigIssues({ ...valid, redirectUri: 'https://other.example/auth/microsoft/callback' }).some(issue => issue.includes('REDIRECT_URI')));
assert.equal(getMicrosoftConfig(origin, { NODE_ENV: 'development' }).tenantId, '');
assert.equal(microsoftConfigIssues(getMicrosoftConfig(origin, { NODE_ENV: 'test' }), { requireSecret: false }).length, 0);

console.log('PASS: Microsoft sign-in configuration checks.');
