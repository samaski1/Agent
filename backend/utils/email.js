const nodemailer = require('nodemailer');

const APP_URL = process.env.APP_URL || 'http://localhost:5173';
const htmlEscape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function realSmtpConfigured() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS &&
    (process.env.SMTP_HOST || process.env.SMTP_SERVICE === 'gmail'));
}

let activeTransporter = null;
let etherealTransporterPromise = null;

function getTransporter() {
  const SMTP_SERVICE = process.env.SMTP_SERVICE;
  const SMTP_HOST = process.env.SMTP_HOST;
  const SMTP_PORT = parseInt(process.env.SMTP_PORT || '465', 10);
  const SMTP_USER = process.env.SMTP_USER;
  const SMTP_PASS = process.env.SMTP_PASS;

  // 1. Official Google Gmail SMTP Configuration
  if (SMTP_USER && SMTP_PASS) {
    if (SMTP_SERVICE === 'gmail' || (SMTP_HOST && SMTP_HOST.includes('gmail'))) {
      if (!activeTransporter) {
        activeTransporter = nodemailer.createTransport({
          service: 'gmail',
          auth: {
            user: SMTP_USER,
            pass: SMTP_PASS
          }
        });
      }
      return Promise.resolve({ 
        transporter: activeTransporter, 
        isRealSmtp: true, 
        fromAddress: `"Deloitte PMO Platform" <${SMTP_USER}>` 
      });
    }

    // Standard Custom / Corporate SMTP
    if (SMTP_HOST) {
      if (!activeTransporter) {
        activeTransporter = nodemailer.createTransport({
          host: SMTP_HOST,
          port: SMTP_PORT,
          secure: SMTP_PORT === 465,
          auth: {
            user: SMTP_USER,
            pass: SMTP_PASS
          },
          tls: {
            rejectUnauthorized: true
          }
        });
      }
      return Promise.resolve({ 
        transporter: activeTransporter, 
        isRealSmtp: true, 
        fromAddress: `"Deloitte PMO Platform" <${SMTP_USER}>` 
      });
    }
  }

  // 2. Automatic Ethereal fallback for local testing when no real SMTP credentials exist
  if (!etherealTransporterPromise) {
    etherealTransporterPromise = (async () => {
      try {
        const testAccount = await nodemailer.createTestAccount();
        const transport = nodemailer.createTransport({
          host: testAccount.smtp.host,
          port: testAccount.smtp.port,
          secure: testAccount.smtp.secure,
          auth: {
            user: testAccount.user,
            pass: testAccount.pass
          }
        });
        return { 
          transporter: transport, 
          isRealSmtp: false, 
          fromAddress: `"Deloitte PMO Platform (Dev)" <${testAccount.user}>` 
        };
      } catch (err) {
        console.warn('[Email Service] Ethereal fallback warning:', err.message);
        return { transporter: null, isRealSmtp: false, fromAddress: 'noreply@deloitte.com' };
      }
    })();
  }

  return etherealTransporterPromise;
}

/**
 * Send organization email verification link via Google Gmail / SMTP
 */
async function sendVerificationEmail(email, name, rawToken) {
  const verificationLink = `${APP_URL}/auth/verify?token=${rawToken}`;
  const subject = 'Verify your Deloitte PMO Platform Account';
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #06080e; color: #ffffff; padding: 20px; }
        .card { max-width: 540px; margin: 0 auto; background: #11151f; border: 1px solid rgba(255,255,255,0.12); border-radius: 20px; padding: 32px; box-shadow: 0 20px 60px rgba(0,0,0,0.6); }
        .header { display: flex; align-items: center; gap: 10px; border-bottom: 1px solid rgba(255,255,255,0.08); padding-bottom: 18px; margin-bottom: 24px; }
        .title { font-size: 20px; font-weight: 700; color: #ffffff; margin: 0; }
        .badge { background: #86bc24; color: #000000; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 6px; text-transform: uppercase; }
        .content { font-size: 14px; line-height: 1.6; color: #cbd5e1; }
        .btn { display: inline-block; background-color: #86bc24; color: #000000 !important; font-weight: 700; font-size: 14px; padding: 14px 28px; text-decoration: none; border-radius: 12px; margin: 24px 0; box-shadow: 0 8px 24px rgba(134,188,36,0.35); }
        .footer { font-size: 11.5px; color: #64748b; margin-top: 24px; border-top: 1px solid rgba(255,255,255,0.06); padding-top: 16px; }
        .link { word-break: break-all; color: #38bdf8; font-size: 12px; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="header">
          <div class="title">Deloitte<span style="color:#86bc24">.</span> PMO Enterprise</div>
          <span class="badge">Security</span>
        </div>
        <div class="content">
          <p>Hello <strong>${name}</strong>,</p>
          <p>Thank you for registering your PMO organisation account. Please click the button below to verify your email address and activate your workspace:</p>
          <div style="text-align: center;">
            <a href="${verificationLink}" class="btn">Verify Email & Create Account</a>
          </div>
          <p>Or copy and paste this verification URL into your browser:</p>
          <p class="link">${verificationLink}</p>
        </div>
        <div class="footer">
          <p>This verification link will expire in 24 hours. If you did not create an account, please disregard this email.</p>
          <p>© 2026 Deloitte PMO Enterprise Platform. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  let previewUrl = null;

  try {
    const { transporter, isRealSmtp, fromAddress } = await getTransporter();
    if (transporter) {
      const info = await transporter.sendMail({
        from: fromAddress,
        to: email,
        subject,
        html
      });

      if (!isRealSmtp) {
        previewUrl = nodemailer.getTestMessageUrl(info);
        console.log(`\x1b[36m[Email Service Dev]\x1b[0m Verification email sent!`);
        console.log(`\x1b[33m[Test Inbox Preview]:\x1b[0m \x1b[32m${previewUrl}\x1b[0m`);
      } else {
        console.log(`\x1b[32m[Official Gmail SMTP]\x1b[0m Verification email successfully delivered to: \x1b[36m${email}\x1b[0m (Message ID: ${info.messageId})`);
      }
    }
  } catch (err) {
    console.error(`\x1b[31m[Email Service Error]\x1b[0m Failed to send email: ${err.message}`);
  }

  console.log(`\x1b[36m[Verification Link]:\x1b[0m \x1b[32m${verificationLink}\x1b[0m`);

  return { success: true, link: verificationLink, previewUrl };
}

/**
 * Send organization password reset link via Google Gmail / SMTP
 */
async function sendResetEmail(email, name, rawToken) {
  const resetLink = `${APP_URL}/auth/reset-password?token=${rawToken}`;
  const subject = 'Reset your Deloitte PMO Platform Password';
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #06080e; color: #ffffff; padding: 20px; }
        .card { max-width: 540px; margin: 0 auto; background: #11151f; border: 1px solid rgba(255,255,255,0.12); border-radius: 20px; padding: 32px; box-shadow: 0 20px 60px rgba(0,0,0,0.6); }
        .header { display: flex; align-items: center; gap: 10px; border-bottom: 1px solid rgba(255,255,255,0.08); padding-bottom: 18px; margin-bottom: 24px; }
        .title { font-size: 20px; font-weight: 700; color: #ffffff; margin: 0; }
        .badge { background: #38bdf8; color: #000000; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 6px; text-transform: uppercase; }
        .content { font-size: 14px; line-height: 1.6; color: #cbd5e1; }
        .btn { display: inline-block; background-color: #38bdf8; color: #000000 !important; font-weight: 700; font-size: 14px; padding: 14px 28px; text-decoration: none; border-radius: 12px; margin: 24px 0; }
        .footer { font-size: 11.5px; color: #64748b; margin-top: 24px; border-top: 1px solid rgba(255,255,255,0.06); padding-top: 16px; }
        .link { word-break: break-all; color: #38bdf8; font-size: 12px; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="header">
          <div class="title">Deloitte<span style="color:#86bc24">.</span> PMO Enterprise</div>
          <span class="badge">Password Reset</span>
        </div>
        <div class="content">
          <p>Hello <strong>${name || 'Colleague'}</strong>,</p>
          <p>We received a request to reset your PMO account password. Please click the button below to set a new password:</p>
          <div style="text-align: center;">
            <a href="${resetLink}" class="btn">Reset Password</a>
          </div>
          <p>Or copy and paste this reset URL into your browser:</p>
          <p class="link">${resetLink}</p>
        </div>
        <div class="footer">
          <p>This password reset link is valid for 1 hour. If you did not request this, you can safely ignore this email.</p>
          <p>© 2026 Deloitte PMO Enterprise Platform. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  let previewUrl = null;

  try {
    const { transporter, isRealSmtp, fromAddress } = await getTransporter();
    if (transporter) {
      const info = await transporter.sendMail({
        from: fromAddress,
        to: email,
        subject,
        html
      });

      if (!isRealSmtp) {
        previewUrl = nodemailer.getTestMessageUrl(info);
        console.log(`\x1b[36m[Email Service Dev]\x1b[0m Password reset email sent! Preview: \x1b[32m${previewUrl}\x1b[0m`);
      } else {
        console.log(`\x1b[32m[Official Gmail SMTP]\x1b[0m Password reset email delivered to: \x1b[36m${email}\x1b[0m`);
      }
    }
  } catch (err) {
    console.error(`\x1b[31m[Email Service Error]\x1b[0m Failed to send reset email: ${err.message}`);
  }

  return { success: true, link: resetLink, previewUrl };
}

/**
 * Send access request receipt confirmation email to applicant
 */
async function sendAccessRequestReceivedEmail(email, name, roleRequested) {
  const subject = 'Your Deloitte PMO Platform Access Request Received';
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #09090b; color: #ffffff; padding: 20px; }
        .card { max-width: 540px; margin: 0 auto; background: #18181b; border: 1px solid #27272a; border-radius: 12px; padding: 32px; box-shadow: 0 12px 36px rgba(0,0,0,0.5); }
        .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #27272a; padding-bottom: 18px; margin-bottom: 24px; }
        .title { font-size: 20px; font-weight: 700; color: #ffffff; margin: 0; }
        .badge { background: #eab308; color: #000000; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 6px; text-transform: uppercase; }
        .content { font-size: 14px; line-height: 1.6; color: #d4d4d8; }
        .footer { font-size: 11.5px; color: #71717a; margin-top: 24px; border-top: 1px solid #27272a; padding-top: 16px; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="header">
          <div class="title">Deloitte<span style="color:#86BC25">.</span> PMO Enterprise</div>
          <span class="badge">Pending Review</span>
        </div>
        <div class="content">
          <p>Hello <strong>${name}</strong>,</p>
          <p>We have successfully received your request for access to the Deloitte PMO Platform for the requested role: <strong style="color: #86BC25;">${roleRequested}</strong>.</p>
          <p>Your request has been routed to our PMO Governance Administrators for review. Once approved, you will receive a confirmation email and can sign in with Microsoft.</p>
        </div>
        <div class="footer">
          <p>Deloitte PMO Platform Access Governance.</p>
          <p>© 2026 Deloitte Enterprise Platform. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  try {
    const { transporter, isRealSmtp, fromAddress } = await getTransporter();
    if (transporter) {
      await transporter.sendMail({ from: fromAddress, to: email, subject, html });
    }
  } catch (err) {
    console.error('[Email Service] Request confirmation error:', err.message);
  }
  return { success: true };
}

/**
 * Send access approved email with set-password link
 */
async function sendAccessApprovedEmail(email, name, assignedRole, rawToken) {
  const setupLink = `${APP_URL}/auth/set-password?token=${rawToken}`;
  const subject = 'Your Deloitte PMO Platform Access Has Been Approved — Set Your Password';
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #09090b; color: #ffffff; padding: 20px; }
        .card { max-width: 540px; margin: 0 auto; background: #18181b; border: 1px solid #27272a; border-radius: 12px; padding: 32px; box-shadow: 0 12px 36px rgba(0,0,0,0.5); }
        .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #27272a; padding-bottom: 18px; margin-bottom: 24px; }
        .title { font-size: 20px; font-weight: 700; color: #ffffff; margin: 0; }
        .badge { background: #86BC25; color: #000000; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 6px; text-transform: uppercase; }
        .content { font-size: 14px; line-height: 1.6; color: #d4d4d8; }
        .btn { display: inline-block; background-color: #86BC25; color: #000000 !important; font-weight: 700; font-size: 14px; padding: 14px 28px; text-decoration: none; border-radius: 8px; margin: 24px 0; }
        .footer { font-size: 11.5px; color: #71717a; margin-top: 24px; border-top: 1px solid #27272a; padding-top: 16px; }
        .link { word-break: break-all; color: #38bdf8; font-size: 12px; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="header">
          <div class="title">Deloitte<span style="color:#86BC25">.</span> PMO Enterprise</div>
          <span class="badge">Approved</span>
        </div>
        <div class="content">
          <p>Hello <strong>${name}</strong>,</p>
          <p>Great news! Your access request to the Deloitte PMO Platform has been approved with the role: <strong style="color: #86BC25;">${assignedRole}</strong>.</p>
          <p>Click the button below to set your account password and get started right away:</p>
          <div style="text-align: center;">
            <a href="${setupLink}" class="btn">Set Password & Activate Workspace</a>
          </div>
          <p>Or paste this secure setup link in your browser:</p>
          <p class="link">${setupLink}</p>
        </div>
        <div class="footer">
          <p>This setup link will expire in 48 hours. For security, please do not share this email.</p>
          <p>© 2026 Deloitte Enterprise Platform. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  let previewUrl = null;
  try {
    const { transporter, isRealSmtp, fromAddress } = await getTransporter();
    if (transporter) {
      const info = await transporter.sendMail({ from: fromAddress, to: email, subject, html });
      if (!isRealSmtp) {
        previewUrl = nodemailer.getTestMessageUrl(info);
        console.log(`\x1b[36m[Email Service Dev]\x1b[0m Access Approved email sent! Test preview: \x1b[32m${previewUrl}\x1b[0m`);
      } else {
        console.log(`\x1b[32m[Official Gmail SMTP]\x1b[0m Access Approved email delivered to: \x1b[36m${email}\x1b[0m`);
      }
    }
  } catch (err) {
    console.error('[Email Service] Error sending approved email:', err.message);
  }

  console.log(`\x1b[36m[Setup Link]:\x1b[0m \x1b[32m${setupLink}\x1b[0m`);
  return { success: true, link: setupLink, previewUrl };
}

/**
 * Send access rejection notification email
 */
async function sendAccessRejectedEmail(email, name, rejectionReason) {
  const subject = 'Update on your Deloitte PMO Platform Access Request';
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #09090b; color: #ffffff; padding: 20px; }
        .card { max-width: 540px; margin: 0 auto; background: #18181b; border: 1px solid #27272a; border-radius: 12px; padding: 32px; box-shadow: 0 12px 36px rgba(0,0,0,0.5); }
        .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #27272a; padding-bottom: 18px; margin-bottom: 24px; }
        .title { font-size: 20px; font-weight: 700; color: #ffffff; margin: 0; }
        .badge { background: #ef4444; color: #ffffff; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 6px; text-transform: uppercase; }
        .content { font-size: 14px; line-height: 1.6; color: #d4d4d8; }
        .reason-box { background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.25); border-radius: 8px; padding: 14px; margin: 16px 0; color: #fca5a5; }
        .footer { font-size: 11.5px; color: #71717a; margin-top: 24px; border-top: 1px solid #27272a; padding-top: 16px; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="header">
          <div class="title">Deloitte<span style="color:#86BC25">.</span> PMO Enterprise</div>
          <span class="badge">Request Declined</span>
        </div>
        <div class="content">
          <p>Hello <strong>${name}</strong>,</p>
          <p>Thank you for your interest in the Deloitte PMO Platform. After reviewing your access request, our governance administrators were unable to approve access at this time.</p>
          ${rejectionReason ? `<div class="reason-box"><strong>Administrator Note:</strong><br/>${rejectionReason}</div>` : ''}
          <p>If you believe this decision was made in error or if your role requirements have changed, please reach out to your PMO lead.</p>
        </div>
        <div class="footer">
          <p>© 2026 Deloitte Enterprise Platform. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  try {
    const { transporter, fromAddress } = await getTransporter();
    if (transporter) {
      await transporter.sendMail({ from: fromAddress, to: email, subject, html });
    }
  } catch (err) {
    console.error('[Email Service] Error sending rejection email:', err.message);
  }
  return { success: true };
}

// Approval is a transactional account message, sent by the durable delivery
// worker after the database transaction commits. Never use the Ethereal test
// inbox for this message: the applicant must receive it at their real address.
async function sendAccountApprovalConfirmation({ email, name, role }) {
  if (!realSmtpConfigured()) throw Object.assign(new Error('SMTP is not configured.'), { status: 503, beforeSend: true });
  const { transporter, isRealSmtp, fromAddress } = await getTransporter();
  if (!transporter || !isRealSmtp) throw Object.assign(new Error('A real SMTP connection is required.'), { status: 503, beforeSend: true });
  const roleName = { user: 'Team Member', manager: 'Manager', pmo: 'PMO', leadership: 'Leadership' }[String(role).toLowerCase()] || role;
  let signInLink = null;
  try {
    const publicUrl = new URL(process.env.PUBLIC_APP_URL || '');
    if (['https:', 'http:'].includes(publicUrl.protocol)
      && !['localhost', '127.0.0.1', '[::1]'].includes(publicUrl.hostname)
      && !publicUrl.username && !publicUrl.password) signInLink = `${publicUrl.origin}/login`;
  } catch { /* A local-only app has no reachable sign-in link. */ }
  const subject = 'Your Deloitte PMO access has been approved';
  const { text, html } = require('../services/emailTemplates').renderEmail({ eyebrow: 'Access approved',
    headline: 'Your PMO access is ready', name,
    intro: `Your access to Deloitte PMO has been approved as ${roleName}. Sign in with Microsoft using your approved account to get started.`,
    details: [{ label: 'Role', value: roleName }, { label: 'Sign-in account', value: email }],
    actionUrl: signInLink, actionLabel: 'Sign in with Microsoft',
    reason: signInLink ? 'If you did not request access, contact your PMO administrator.'
      : 'Open the PMO application on its configured computer. If you did not request access, contact your PMO administrator.' });
  try {
    return await transporter.sendMail({ from: fromAddress, to: email, subject, text, html });
  } catch (error) {
    if (['ECONNECTION', 'ETIMEDOUT', 'EDNS', 'ESOCKET', 'EAUTH'].includes(error.code)) {
      error.beforeSend = true;
      error.status = 503;
    }
    if (Number.isInteger(error.responseCode)) {
      error.smtpResponseCode = error.responseCode;
      // An explicit temporary SMTP rejection is safe to retry. A permanent
      // rejection remains failed rather than sending again.
      error.status = error.responseCode >= 400 && error.responseCode < 500 ? 503 : 400;
    }
    throw error;
  }
}

module.exports = {
  sendVerificationEmail,
  sendResetEmail,
  sendAccessRequestReceivedEmail,
  sendAccessApprovedEmail,
  sendAccessRejectedEmail,
  realSmtpConfigured,
  sendAccountApprovalConfirmation
};

