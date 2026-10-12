const TEST_ID = 'fade73ef-3892-478c-a3ba-7b0b6442375e';
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getMicrosoftConfig(appOrigin, env = process.env) {
  const testId = env.NODE_ENV === 'test' ? TEST_ID : '';
  return {
    tenantId: env.TENANT_ID || testId || env.MICROSOFT_TENANT_ID || '',
    clientId: env.CLIENT_ID || testId || env.MICROSOFT_CLIENT_ID || '',
    clientSecret: env.CLIENT_SECRET || env.MICROSOFT_CLIENT_SECRET || '',
    redirectUri: env.REDIRECT_URI || env.MICROSOFT_REDIRECT_URI || `${appOrigin}/auth/microsoft/callback`,
    appOrigin
  };
}

function microsoftConfigIssues(config, { requireSecret = true } = {}) {
  const issues = [];
  if (!GUID.test(config.tenantId || '')) issues.push('TENANT_ID or MICROSOFT_TENANT_ID must be a tenant GUID');
  if (!GUID.test(config.clientId || '')) issues.push('CLIENT_ID or MICROSOFT_CLIENT_ID must be an application GUID');
  if (requireSecret && (!config.clientSecret || /YOUR_|CHANGE_ME|<.*>/.test(config.clientSecret))) {
    issues.push('CLIENT_SECRET or MICROSOFT_CLIENT_SECRET is required');
  }

  try {
    const redirect = new URL(config.redirectUri);
    const app = new URL(config.appOrigin);
    if (redirect.origin !== app.origin || redirect.pathname !== '/auth/microsoft/callback' || redirect.search || redirect.hash) {
      issues.push('REDIRECT_URI must be the app origin followed by /auth/microsoft/callback');
    }
    if (redirect.protocol !== 'https:' && !(redirect.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(redirect.hostname))) {
      issues.push('REDIRECT_URI must use HTTPS except on localhost');
    }
  } catch {
    issues.push('REDIRECT_URI and APP_ORIGIN must be absolute URLs');
  }
  return issues;
}

module.exports = { getMicrosoftConfig, microsoftConfigIssues };
