const { randomBytes } = require('crypto');

const address = value => {
  const email = String(value || '').trim();
  if (!/^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
    throw new Error('A valid sender and recipient email address are required.');
  }
  return email;
};
const header = value => `=?UTF-8?B?${Buffer.from(String(value || ''), 'utf8').toString('base64')}?=`;
const encoded = value => Buffer.from(value).toString('base64').replace(/.{1,76}/g, '$&\r\n').trimEnd();

function buildMime({ from, to, subject, text, html, pdf = null, filename = null }) {
  const alternative = `pmo-alt-${randomBytes(12).toString('hex')}`;
  const mixed = pdf ? `pmo-mixed-${randomBytes(12).toString('hex')}` : null;
  const lines = [`From: <${address(from)}>`, `To: <${address(to)}>`, `Subject: ${header(subject)}`, `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0', `Content-Type: multipart/${mixed ? 'mixed' : 'alternative'}; boundary="${mixed || alternative}"`, ''];
  if (mixed) lines.push(`--${mixed}`, `Content-Type: multipart/alternative; boundary="${alternative}"`, '');
  lines.push(`--${alternative}`, 'Content-Type: text/plain; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', encoded(Buffer.from(String(text || ''), 'utf8')), '');
  lines.push(`--${alternative}`, 'Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', encoded(Buffer.from(String(html || ''), 'utf8')), '', `--${alternative}--`);
  if (mixed) {
    const safeName = String(filename || 'PMO_Status.pdf').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100);
    lines.push('', `--${mixed}`, `Content-Type: application/pdf; name="${safeName}"`,
      'Content-Transfer-Encoding: base64', `Content-Disposition: attachment; filename="${safeName}"`, '', encoded(pdf), '', `--${mixed}--`);
  }
  return Buffer.from(lines.join('\r\n') + '\r\n', 'utf8').toString('base64');
}

module.exports = { buildMime };
