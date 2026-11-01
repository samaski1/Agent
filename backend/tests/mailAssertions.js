const assert = require('node:assert/strict');

function capturedMail(options) {
  if (!String(options.headers?.['Content-Type'] || '').startsWith('text/plain')) return JSON.parse(options.body);
  const mime = Buffer.from(String(options.body), 'base64').toString('utf8');
  const to = mime.match(/^To: <([^>]+)>/m)?.[1];
  const subjectHeader = mime.match(/^Subject: =\?UTF-8\?B\?([^?]+)\?=/m)?.[1];
  const subject = subjectHeader ? Buffer.from(subjectHeader, 'base64').toString('utf8') : '';
  const part = kind => {
    const match = mime.match(new RegExp(`Content-Type: text/${kind}; charset="utf-8"\\r\\nContent-Transfer-Encoding: base64\\r\\n\\r\\n([A-Za-z0-9+/=\\r\\n]+)`));
    return match ? Buffer.from(match[1].replace(/\s/g, ''), 'base64').toString('utf8') : '';
  };
  const pdf = mime.match(/Content-Type: application\/pdf;[^\r\n]*\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment;[^\r\n]*\r\n\r\n([A-Za-z0-9+/=\r\n]+)/);
  assert.ok(to && subject && part('html') && part('plain'), 'MIME contains recipient, subject, HTML and plain text');
  return { mime, message: { subject, toRecipients: [{ emailAddress: { address: to } }],
    body: { contentType: 'HTML', content: part('html') },
    attachments: pdf ? [{ contentBytes: pdf[1].replace(/\s/g, '') }] : [] }, text: part('plain') };
}

module.exports = { capturedMail };
