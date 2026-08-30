const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { User, EmailVerification, PasswordResetToken, sequelize } = require('../models/index');
const { JWT_SECRET, verifyToken } = require('../middleware/auth');
const { loginLimiter, registerLimiter, forgotPasswordLimiter } = require('../middleware/rateLimit');
const { generateToken, hashToken, verifyToken: verifySecureToken } = require('../utils/token');
const { sendVerificationEmail, sendResetEmail } = require('../utils/email');

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS || '12', 10);
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const ALLOWED_EMAIL_DOMAIN = process.env.ALLOWED_EMAIL_DOMAIN || '';
const APP_URL = process.env.APP_URL || 'http://localhost:5173';
const IS_PROD = process.env.NODE_ENV === 'production';

// Quick Role Access default fallback map
const defaultUsersMap = {
  'thrishin.anchan@gmail.com': { id: 'u1', name: 'Thrishin Anchan', role: 'PMO', avatar: 'TA', department: 'PMO', workload: 72, skills: ['Portfolio Management', 'Risk Auditing'], available: true },
  'pratik.deshmukh@gmail.com': { id: 'u2', name: 'Pratik Deshmukh', role: 'Manager', avatar: 'PD', department: 'Engineering', workload: 85, skills: ['Backend Architecture', 'Node.js'], available: true },
  'sachin.maski@gmail.com': { id: 'u3', name: 'Sachin Maski', role: 'Team Member', avatar: 'SM', department: 'Engineering', workload: 60, skills: ['React', 'TypeScript'], available: true },
  'pritish.naik@gmail.com': { id: 'u5', name: 'Pritish Naik', role: 'Leadership', avatar: 'PN', department: 'C-Suite', workload: 30, skills: ['Strategy', 'Capital Allocations'], available: true }
};

// Password strength validation helper
const validatePassword = (password) => {
  if (!password || password.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(password)) return 'Password must contain at least one uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Password must contain at least one lowercase letter.';
  if (!/\d/.test(password)) return 'Password must contain at least one digit.';
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) return 'Password must contain at least one special character.';
  return null;
};

// Set secure session cookie helper
const setSessionCookie = (res, token) => {
  const cookieOptions = {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
  };
  res.cookie('pmo_token', token, cookieOptions);
  res.cookie('token', token, cookieOptions);
};

// =========================================================================
// 1. POST /register — Send Verification Link First, Create Account on Verify
// =========================================================================
router.post('/register', registerLimiter, async (req, res) => {
  const { name, email, password, confirmPassword, role } = req.body;

  // 1. All fields present?
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Full name, organization email, and password are required.' });
  }

  if (confirmPassword && password !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }

  const cleanEmail = email.toLowerCase().trim();

  // 2. Email domain validation
  if (ALLOWED_EMAIL_DOMAIN) {
    const expectedDomain = ALLOWED_EMAIL_DOMAIN.startsWith('@') ? ALLOWED_EMAIL_DOMAIN : `@${ALLOWED_EMAIL_DOMAIN}`;
    if (!cleanEmail.endsWith(expectedDomain.toLowerCase())) {
      return res.status(400).json({ error: `Only organization emails (${expectedDomain}) are permitted.` });
    }
  }

  // 3. Password strength rules
  const passwordError = validatePassword(password);
  if (passwordError) {
    return res.status(400).json({ error: passwordError });
  }

  try {
    // 4. Check if account already exists
    let existingUser = null;
    try {
      existingUser = await User.findOne({
        where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), cleanEmail)
      });
    } catch (e) {}

    if (existingUser) {
      return res.status(400).json({ error: 'An account with this email address is already registered.' });
    }

    // 5. Hash password with bcrypt (12 rounds)
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    // 6. Generate secure random verification token
    const rawToken = generateToken();
    const tokenHash = await hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours expiry

    // 7. Store pending registration payload (Account will be created ONLY when user verifies)
    try {
      await EmailVerification.destroy({ where: { email: cleanEmail, verifiedAt: null } });
    } catch (e) {}

    await EmailVerification.create({
      id: `ev_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      email: cleanEmail,
      tokenHash,
      pendingData: {
        name: name.trim(),
        email: cleanEmail,
        passwordHash,
        role: role || 'Team Member'
      },
      expiresAt
    });

    // 8. Dispatch verification email to the user's mailbox
    const emailResult = await sendVerificationEmail(cleanEmail, name.trim(), rawToken);

    return res.status(201).json({
      success: true,
      message: `A verification link has been sent to ${cleanEmail}. Please click the link in your email to verify and create your account.`,
      previewUrl: emailResult?.previewUrl,
      verificationLink: !process.env.SMTP_HOST ? emailResult?.link : undefined
    });

  } catch (err) {
    console.error('[Auth API] Registration exception:', err);
    return res.status(500).json({ error: 'Registration failed due to a server error. Please try again.' });
  }
});

// =========================================================================
// 1b. POST /resend-verification — Resend Verification Link
// =========================================================================
router.post('/resend-verification', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email is required.' });

  const cleanEmail = email.toLowerCase().trim();
  try {
    const existingUser = await User.findOne({
      where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), cleanEmail)
    });

    if (existingUser && existingUser.is_verified) {
      return res.json({ success: true, message: 'Your account is already verified! Please sign in.' });
    }

    const pendingRecord = await EmailVerification.findOne({
      where: {
        email: cleanEmail,
        verifiedAt: null,
        expiresAt: { [Op.gt]: new Date() }
      }
    });

    if (!pendingRecord) {
      return res.status(400).json({ error: 'No pending registration found for this email. Please register first.' });
    }

    const rawToken = generateToken();
    const tokenHash = await hashToken(rawToken);
    pendingRecord.tokenHash = tokenHash;
    pendingRecord.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await pendingRecord.save();

    const recipientName = pendingRecord.pendingData?.name || 'Colleague';
    const emailResult = await sendVerificationEmail(cleanEmail, recipientName, rawToken);

    return res.json({
      success: true,
      message: `Verification link resent to ${cleanEmail}.`,
      previewUrl: emailResult?.previewUrl,
      verificationLink: !process.env.SMTP_HOST ? emailResult?.link : undefined
    });
  } catch (err) {
    console.error('[Auth API] Resend verification error:', err);
    return res.status(500).json({ error: 'Failed to resend verification link.' });
  }
});

// =========================================================================
// 2. GET /verify — Verify Email Link & Officially Create User Account
// =========================================================================
router.get('/verify', async (req, res) => {
  const rawToken = req.query.token;

  if (!rawToken) {
    return res.status(400).json({ error: 'Verification token is required.' });
  }

  try {
    // 1. Load all unexpired, unverified verification records
    const pendingVerifications = await EmailVerification.findAll({
      where: {
        verifiedAt: null,
        expiresAt: { [Op.gt]: new Date() }
      }
    });

    let matchedRecord = null;

    // 2. Compare raw token against token hashes
    for (const record of pendingVerifications) {
      const isMatch = await verifySecureToken(rawToken, record.tokenHash);
      if (isMatch) {
        matchedRecord = record;
        break;
      }
    }

    if (!matchedRecord) {
      if (req.accepts('html')) {
        return res.redirect(`${APP_URL}/login?error=invalid_or_expired_token`);
      }
      return res.status(400).json({ error: 'Invalid or expired verification link.' });
    }

    let userEmail = matchedRecord.email;

    // 3. If pendingData exists -> OFFICIALLY CREATE THE USER ACCOUNT NOW!
    if (matchedRecord.pendingData && matchedRecord.pendingData.email) {
      const data = matchedRecord.pendingData;
      userEmail = data.email;

      let user = await User.findOne({
        where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), data.email.toLowerCase().trim())
      });

      if (!user) {
        const userId = `u_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        const avatarInitials = (data.name || 'User').split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);

        user = await User.create({
          id: userId,
          name: data.name,
          email: data.email.toLowerCase().trim(),
          password_hash: data.passwordHash,
          role: data.role || 'Team Member',
          is_verified: true,
          avatar: avatarInitials,
          department: 'Engineering',
          workload: 0,
          available: true,
          skills: []
        });

        matchedRecord.userId = user.id;
        console.log(`[Auth API] Official user account created after email verification: ${user.id} (${user.email})`);
      } else {
        user.is_verified = true;
        await user.save();
      }
    } else if (matchedRecord.userId) {
      await User.update(
        { is_verified: true },
        { where: { id: matchedRecord.userId } }
      );
    }

    // 4. Mark verification record as verified
    matchedRecord.verifiedAt = new Date();
    await matchedRecord.save();

    if (req.accepts('html')) {
      return res.redirect(`${APP_URL}/login?verified=true&email=${encodeURIComponent(userEmail || '')}`);
    }

    return res.json({
      success: true,
      message: 'Email verified successfully! Your account has been created and activated. You can now log in.'
    });

  } catch (err) {
    console.error('[Auth API] Verify email error:', err);
    return res.status(500).json({ error: 'Failed to verify email.' });
  }
});

// =========================================================================
// 3. POST /login — Login with Email + Password / Quick Role Access
// =========================================================================
router.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Email is required.' });
  }

  const cleanEmail = email.toLowerCase().trim();

  try {
    let user = null;
    try {
      user = await User.findOne({
        where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), cleanEmail)
      });
    } catch (dbErr) {
      console.warn('[Auth API] DB lookup fallback in login:', dbErr.message);
    }

    // Fallback for default 4 quick-role access profiles (PMO, Manager, Team Member, Leadership)
    if (!user) {
      const template = defaultUsersMap[cleanEmail];
      if (template) {
        user = template;
      }
    }

    // If user is not found, check if there is a pending unverified registration
    if (!user) {
      const pendingReg = await EmailVerification.findOne({
        where: { email: cleanEmail, verifiedAt: null }
      });
      if (pendingReg) {
        return res.status(403).json({
          error: 'Please verify your organisation email before logging in. Check your inbox to activate your account.'
        });
      }
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // If password provided -> verify credentials
    if (password) {
      if (user.is_verified === false) {
        return res.status(403).json({
          error: 'Please verify your organisation email before logging in. Check your inbox.'
        });
      }

      if (user.password_hash) {
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
          return res.status(401).json({ error: 'Invalid email or password' });
        }
      }
    }

    // Update last_login timestamp
    if (user.save) {
      user.last_login = new Date();
      await user.save().catch(() => {});
    }

    // Generate JWT session token (7 days expiry)
    const token = jwt.sign(
      { id: user.id, role: user.role, name: user.name, email: user.email },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    // Set HTTP-only secure cookie
    setSessionCookie(res, token);

    // Return sanitized user profile (never password_hash)
    return res.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        avatar_url: user.avatar_url,
        workload: user.workload || 0,
        department: user.department,
        skills: user.skills || [],
        available: user.available !== false,
        is_verified: user.is_verified !== false
      }
    });

  } catch (err) {
    console.error('[Auth API] Login exception:', err);
    return res.status(500).json({ error: 'Server error during login.' });
  }
});

// =========================================================================
// 4. POST /logout — Clear Session Cookie
// =========================================================================
router.post('/logout', (req, res) => {
  res.clearCookie('pmo_token', { httpOnly: true, sameSite: 'lax' });
  res.clearCookie('token', { httpOnly: true, sameSite: 'lax' });
  return res.json({ success: true, message: 'Logged out successfully.' });
});

// =========================================================================
// 5. POST /forgot-password — Request Reset Link
// =========================================================================
router.post('/forgot-password', forgotPasswordLimiter, async (req, res) => {
  const { email } = req.body;

  const standardResponse = {
    success: true,
    message: 'If this email is registered, you will receive a reset link.'
  };

  if (!email) {
    return res.json(standardResponse);
  }

  const cleanEmail = email.toLowerCase().trim();

  try {
    let user = null;
    try {
      user = await User.findOne({
        where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), cleanEmail)
      });
    } catch (e) {}

    if (!user) {
      const template = defaultUsersMap[cleanEmail];
      if (template) user = template;
    }

    if (user && user.id) {
      try {
        await PasswordResetToken.destroy({ where: { userId: user.id } });
      } catch (e) {}

      const rawToken = generateToken();
      const tokenHash = await hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour expiry

      await PasswordResetToken.create({
        id: `prt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        userId: user.id,
        tokenHash,
        expiresAt
      });

      const emailResult = await sendResetEmail(cleanEmail, user.name, rawToken);
      if (!process.env.SMTP_HOST) {
        standardResponse.resetLink = emailResult?.link;
        standardResponse.previewUrl = emailResult?.previewUrl;
      }
    }

    return res.json(standardResponse);

  } catch (err) {
    console.error('[Auth API] Forgot password error:', err);
    return res.json(standardResponse);
  }
});

// =========================================================================
// 6. POST /reset-password — Set New Password
// =========================================================================
router.post('/reset-password', async (req, res) => {
  const { token, newPassword, confirmPassword } = req.body;

  if (!token || !newPassword) {
    return res.status(400).json({ error: 'Reset token and new password are required.' });
  }

  if (confirmPassword && newPassword !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }

  const passwordError = validatePassword(newPassword);
  if (passwordError) {
    return res.status(400).json({ error: passwordError });
  }

  try {
    const pendingTokens = await PasswordResetToken.findAll({
      where: {
        usedAt: null,
        expiresAt: { [Op.gt]: new Date() }
      }
    });

    let matchedTokenRecord = null;

    for (const record of pendingTokens) {
      const isMatch = await verifySecureToken(token, record.tokenHash);
      if (isMatch) {
        matchedTokenRecord = record;
        break;
      }
    }

    if (!matchedTokenRecord) {
      return res.status(400).json({ error: 'Invalid or expired reset link.' });
    }

    const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

    await User.update(
      { password_hash: newHash },
      { where: { id: matchedTokenRecord.userId } }
    );

    matchedTokenRecord.usedAt = new Date();
    await matchedTokenRecord.save();

    console.log(`[Auth API] Password successfully reset for user: ${matchedTokenRecord.userId}`);

    return res.json({ success: true, message: 'Password reset. Please log in.' });

  } catch (err) {
    console.error('[Auth API] Reset password exception:', err);
    return res.status(500).json({ error: 'Failed to reset password.' });
  }
});

// =========================================================================
// 7. GET /me — Current Authenticated User Session
// =========================================================================
router.get('/me', verifyToken, async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) {
      const fallbackUser = Object.values(defaultUsersMap).find(u => u.id === req.user.id);
      if (fallbackUser) {
        return res.json(fallbackUser);
      }
      return res.status(404).json({ error: 'User not found.' });
    }

    return res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar,
      avatar_url: user.avatar_url,
      workload: user.workload || 0,
      department: user.department,
      job_title: user.job_title,
      skills: user.skills || [],
      available: user.available !== false,
      is_verified: user.is_verified !== false
    });
  } catch (err) {
    console.error('[Auth API] Me error:', err);
    return res.status(500).json({ error: 'Server error retrieving current session.' });
  }
});

module.exports = router;
