const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

const plain = value => String(value ?? '').replace(/\r\n?/g, '\n');

function formatDate(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return value ? plain(value) : '';
  const date = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== match[0]) return plain(value);
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}

function renderEmail({ eyebrow, headline, name, intro, details = [], actionUrl = null,
  actionLabel = 'Open in Deloitte PMO', reason = '', footer = '' }) {
  const rows = details.filter(item => item?.label && item.value != null && item.value !== '');
  const detailHtml = rows.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e2e7df;background:#f7f9f6;margin:25px 0 0;">${rows.map(item =>
    `<tr><td class="detail-label" style="padding:12px 20px;border-bottom:1px solid #e2e7df;color:#5f6a60;font:700 12px/18px Arial,Helvetica,sans-serif;width:34%;vertical-align:top;">${escapeHtml(item.label)}</td><td class="detail-value" style="padding:12px 20px;border-bottom:1px solid #e2e7df;color:#152016;font:16px/23px Arial,Helvetica,sans-serif;word-break:break-word;">${escapeHtml(item.value)}</td></tr>`
  ).join('')}</table>` : '';
  const actionHtml = actionUrl ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:27px 0 0;"><tr><td bgcolor="#86bc25" style="background:#86bc25;border-radius:4px;"><a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:16px 25px;color:#101610;font:700 16px/21px Arial,Helvetica,sans-serif;text-decoration:none;">${escapeHtml(actionLabel)} &rarr;</a></td></tr></table>` : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>@media screen and (max-width:640px){.email-pad{padding:25px 20px!important}.email-title{font-size:30px!important;line-height:37px!important}.email-shell{width:100%!important}.detail-label,.detail-value{display:block!important;width:auto!important;border-bottom:0!important}.detail-label{padding-bottom:0!important}.detail-value{padding-top:2px!important}}</style></head>
<body style="margin:0;padding:0;background:#f2f4f2;color:#182018;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f2f4f2;"><tr><td align="center" style="padding:24px 16px;">
<table class="email-shell" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:960px;background:#ffffff;border:1px solid #dfe5de;">
<tr><td class="email-pad" style="background:#171a18;padding:27px 48px;border-bottom:5px solid #86bc25;"><span style="color:#ffffff;font:700 24px/30px Arial,Helvetica,sans-serif;letter-spacing:-.5px;">Deloitte<span style="color:#86bc25;">.</span> PMO</span><div style="margin-top:5px;color:#e1e8dd;font:12px/18px Arial,Helvetica,sans-serif;letter-spacing:1.4px;text-transform:uppercase;">Portfolio governance &amp; delivery</div></td></tr>
<tr><td class="email-pad" style="padding:43px 48px 37px;">
<div style="color:#4d7900;font:700 12px/18px Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;">${escapeHtml(eyebrow)}</div>
<h1 class="email-title" style="margin:12px 0 22px;color:#101510;font:700 40px/47px Arial,Helvetica,sans-serif;letter-spacing:-1px;">${escapeHtml(headline)}</h1>
<p style="margin:0 0 15px;color:#263027;font:18px/28px Arial,Helvetica,sans-serif;">Hi ${escapeHtml(name || 'there')},</p>
<p style="margin:0;color:#263027;font:18px/28px Arial,Helvetica,sans-serif;">${escapeHtml(intro).replace(/\r\n?|\n/g, '<br>')}</p>
${detailHtml}${actionHtml}
${reason ? `<p style="margin:27px 0 0;color:#5d685e;font:14px/22px Arial,Helvetica,sans-serif;">${escapeHtml(reason)}</p>` : ''}
</td></tr><tr><td class="email-pad" style="padding:20px 48px;background:#f7f9f6;border-top:1px solid #e1e6df;color:#68736a;font:13px/21px Arial,Helvetica,sans-serif;">${escapeHtml(footer || 'Deloitte PMO · Automated project notification')}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [eyebrow, headline, '', `Hi ${name || 'there'},`, '', plain(intro),
    ...rows.map(item => `${item.label}: ${plain(item.value)}`),
    ...(actionUrl ? ['', `${actionLabel}: ${actionUrl}`] : []),
    ...(reason ? ['', plain(reason)] : []), '', footer || 'Deloitte PMO · Automated project notification'].join('\n');
  return { html, text };
}

module.exports = { renderEmail, escapeHtml, formatDate };
