const nodemailer = require('nodemailer');

const APP_URL = process.env.APP_URL || 'http://localhost:5173';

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
            rejectUnauthorized: false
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

module.exports = {
  sendVerificationEmail,
  sendResetEmail
};
