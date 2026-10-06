const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { User, AccessRequest, EmailVerification, PasswordResetToken, sequelize } = require('../models/index');
const { JWT_SECRET, verifyToken, requireRole } = require('../middleware/auth');
const { loginLimiter, registerLimiter, forgotPasswordLimiter } = require('../middleware/rateLimit');
const { generateToken, hashToken, verifyToken: verifySecureToken } = require('../utils/token');
const { 
  sendVerificationEmail, 
  sendResetEmail, 
  sendAccessRequestReceivedEmail, 
  sendAccessApprovedEmail, 
  sendAccessRejectedEmail 
} = require('../utils/email');

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS || '12', 10);
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const APP_URL = process.env.APP_URL || 'http://localhost:5173';
const IS_PROD = process.env.NODE_ENV === 'production';

// Quick Role Access default fallback map (Preserved for instant 1-click login)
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
// 1. POST /request-access — Public Access Request Form Submission
// =========================================================================
router.post('/request-access', registerLimiter, async (req, res) => {
  const { name, email, roleRequested, reason } = req.body;

  if (!name || !email) {
    return res.status(400).json({ error: 'Full name and email address are required.' });
  }

  const cleanEmail = email.toLowerCase().trim();
  const validRoles = ['Team Member', 'Manager', 'PMO', 'Leadership'];
  const requestedRole = validRoles.includes(roleRequested) ? roleRequested : 'Team Member';

  try {
    // 1. Check if user account already exists
    const existingUser = await User.findOne({
      where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), cleanEmail)
    });

    if (existingUser && existingUser.is_verified) {
      return res.status(400).json({ 
        error: 'An active user account is already registered with this email address. Please sign in.' 
      });
    }

    // 2. Check if there is already an active pending request
    const existingRequest = await AccessRequest.findOne({
      where: {
        email: cleanEmail,
        status: 'pending'
      }
    });

    if (existingRequest) {
      existingRequest.name = name.trim();
      existingRequest.roleRequested = requestedRole;
      existingRequest.reason = reason ? reason.trim() : existingRequest.reason;
      await existingRequest.save();

      return res.status(200).json({
        success: true,
        message: 'Your access request has been updated and is pending administrator review.',
        requestId: existingRequest.id
      });
    }

    // 3. Create new AccessRequest record
    const requestId = 'req_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const newRequest = await AccessRequest.create({
      id: requestId,
      name: name.trim(),
      email: cleanEmail,
      roleRequested: requestedRole,
      reason: reason ? reason.trim() : '',
      status: 'pending'
    });

    // 4. Send confirmation email to applicant
    await sendAccessRequestReceivedEmail(cleanEmail, name.trim(), requestedRole);

    return res.status(201).json({
      success: true,
      message: 'Your access request has been submitted successfully. A PMO administrator will review your request and send your setup link upon approval.',
      requestId: newRequest.id
    });

  } catch (err) {
    console.error('[Auth API] Request access error:', err);
    return res.status(500).json({ error: 'Failed to submit access request. Please try again.' });
  }
});

// =========================================================================
// 2. GET /access-requests — Admin View to List All Access Requests
// =========================================================================
router.get('/access-requests', verifyToken, requireRole('PMO'), async (req, res) => {
  try {
    const requests = await AccessRequest.findAll({
      order: [['createdAt', 'DESC']]
    });

    const stats = {
      total: requests.length,
      pending: requests.filter(r => r.status === 'pending').length,
      approved: requests.filter(r => r.status === 'approved').length,
      rejected: requests.filter(r => r.status === 'rejected').length
    };

    return res.json({
      success: true,
      requests,
      stats
    });
  } catch (err) {
    console.error('[Auth API] Get access requests error:', err);
    return res.status(500).json({ error: 'Failed to fetch access requests.' });
  }
});

// =========================================================================
// 3. POST /access-requests/:id/approve — Admin Approves Request & Generates Setup Token
// =========================================================================
router.post('/access-requests/:id/approve', verifyToken, requireRole('PMO'), async (req, res) => {
  const { id } = req.params;
  const { assignedRole, adminName } = req.body;

  try {
    const accessReq = await AccessRequest.findByPk(id);
    if (!accessReq) {
      return res.status(404).json({ error: 'Access request not found.' });
    }

    const finalRole = assignedRole || 'Team Member';
    if (!['Team Member', 'Manager', 'PMO', 'Leadership'].includes(finalRole)) return res.status(400).json({ error: 'Choose a valid role.' });
    if (accessReq.status !== 'pending') return res.status(409).json({ error: 'This request has already been reviewed.' });
    const rawToken = generateToken();
    const tokenHash = await hashToken(rawToken);
    const tokenExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48 hours validity

    accessReq.status = 'approved';
    accessReq.assignedRole = finalRole;
    accessReq.approvedBy = adminName || 'PMO Lead';
    accessReq.approvedAt = new Date();
    accessReq.tokenHash = tokenHash;
    accessReq.tokenExpiresAt = tokenExpiresAt;
    accessReq.rejectionReason = null;
    await accessReq.save();

    // Send setup email with one-time setup token link
    const emailResult = await sendAccessApprovedEmail(accessReq.email, accessReq.name, finalRole, rawToken);

    return res.json({
      success: true,
      message: 'Access approved for ' + accessReq.name + ' (' + finalRole + '). Setup invitation email sent.',
    });

  } catch (err) {
    console.error('[Auth API] Approve request error:', err);
    return res.status(500).json({ error: 'Failed to approve access request.' });
  }
});

// =========================================================================
// 4. POST /access-requests/:id/reject — Admin Rejects Request
// =========================================================================
router.post('/access-requests/:id/reject', verifyToken, requireRole('PMO'), async (req, res) => {
  const { id } = req.params;
  const { rejectionReason } = req.body;

  try {
    const accessReq = await AccessRequest.findByPk(id);
    if (!accessReq) {
      return res.status(404).json({ error: 'Access request not found.' });
    }

    accessReq.status = 'rejected';
    accessReq.rejectionReason = rejectionReason || 'Your access request could not be approved at this time.';
    accessReq.tokenHash = null;
    accessReq.tokenExpiresAt = null;
    await accessReq.save();

    // Send courteous rejection email
    await sendAccessRejectedEmail(accessReq.email, accessReq.name, accessReq.rejectionReason);

    return res.json({
      success: true,
      message: 'Access request for ' + accessReq.name + ' has been rejected.'
    });

  } catch (err) {
    console.error('[Auth API] Reject request error:', err);
    return res.status(500).json({ error: 'Failed to reject access request.' });
  }
});

// =========================================================================
// 5. GET /setup-token-info — Validate Set-Password Token on Link Click
// =========================================================================
router.get('/setup-token-info', async (req, res) => {
  const { token } = req.query;

  if (!token) {
    return res.status(400).json({ error: 'Setup token is required.' });
  }

  try {
    const approvedRequests = await AccessRequest.findAll({
      where: {
        status: 'approved',
        activatedAt: null,
        tokenExpiresAt: { [Op.gt]: new Date() }
      }
    });

    let matchedRequest = null;
    for (const reqRecord of approvedRequests) {
      if (reqRecord.tokenHash) {
        const isMatch = await verifySecureToken(token, reqRecord.tokenHash);
        if (isMatch) {
          matchedRequest = reqRecord;
          break;
        }
      }
    }

    if (!matchedRequest) {
      return res.status(400).json({ error: 'Invalid, already used, or expired setup token link. Please request access again.' });
    }

    return res.json({
      valid: true,
      name: matchedRequest.name,
      email: matchedRequest.email,
      assignedRole: matchedRequest.assignedRole || matchedRequest.roleRequested
    });

  } catch (err) {
    console.error('[Auth API] Setup token info error:', err);
    return res.status(500).json({ error: 'Failed to validate setup token.' });
  }
});

// =========================================================================
// 6. POST /set-password — User Sets Password & Officially Provisions Account
// =========================================================================
router.post('/set-password', async (req, res) => {
  const { token, password, confirmPassword } = req.body;

  if (!token || !password) {
    return res.status(400).json({ error: 'Setup token and password are required.' });
  }

  if (confirmPassword && password !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }

  const passwordError = validatePassword(password);
  if (passwordError) {
    return res.status(400).json({ error: passwordError });
  }

  try {
    const approvedRequests = await AccessRequest.findAll({
      where: {
        status: 'approved',
        activatedAt: null,
        tokenExpiresAt: { [Op.gt]: new Date() }
      }
    });

    let matchedRequest = null;
    for (const reqRecord of approvedRequests) {
      if (reqRecord.tokenHash) {
        const isMatch = await verifySecureToken(token, reqRecord.tokenHash);
        if (isMatch) {
          matchedRequest = reqRecord;
          break;
        }
      }
    }

    if (!matchedRequest) {
      return res.status(400).json({ error: 'Invalid or expired setup token.' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const cleanEmail = matchedRequest.email.toLowerCase().trim();
    const assignedRole = matchedRequest.assignedRole || matchedRequest.roleRequested || 'Team Member';
    const avatarInitials = (matchedRequest.name || 'User').split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);

    // 1. Create or update User in DB
    let user = await User.findOne({
      where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), cleanEmail)
    });

    if (!user) {
      const userId = 'u_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
      user = await User.create({
        id: userId,
        name: matchedRequest.name,
        email: cleanEmail,
        password_hash: passwordHash,
        role: assignedRole,
        is_verified: true,
        avatar: avatarInitials,
        department: assignedRole === 'PMO' ? 'PMO' : assignedRole === 'Leadership' ? 'C-Suite' : 'Engineering',
        workload: 0,
        available: true,
        skills: []
      });
      console.log('[Auth API] New user account created via access approval: ' + user.id + ' (' + user.email + ', ' + user.role + ')');
    } else {
      user.name = matchedRequest.name;
      user.password_hash = passwordHash;
      user.role = assignedRole;
      user.is_verified = true;
      await user.save();
      console.log('[Auth API] Existing user account updated and activated: ' + user.id + ' (' + user.email + ', ' + user.role + ')');
    }

    // 2. Mark AccessRequest as activated and invalidate token
    matchedRequest.activatedAt = new Date();
    matchedRequest.tokenHash = null;
    matchedRequest.tokenExpiresAt = null;
    await matchedRequest.save();

    // 3. Issue JWT session token
    const sessionToken = jwt.sign(
      { id: user.id, passwordVersion: user.password_hash.slice(-16) },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );
    setSessionCookie(res, sessionToken);

    return res.json({
      success: true,
      message: 'Account activated successfully! You are now logged in.',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        department: user.department,
        workload: user.workload || 0,
        skills: user.skills || [],
        available: user.available !== false,
        is_verified: true
      }
    });

  } catch (err) {
    console.error('[Auth API] Set password error:', err);
    return res.status(500).json({ error: 'Failed to set password and activate account.' });
  }
});

// =========================================================================
// 7. POST /login — Login with Email + Password OR Quick Role Access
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

    // If user not found, check if there is an access request pending or approved
    if (!user) {
      const pendingReq = await AccessRequest.findOne({
        where: { email: cleanEmail }
      });
      if (pendingReq) {
        if (pendingReq.status === 'pending') {
          return res.status(403).json({
            error: 'Your access request is currently pending administrator review. You will receive an email once approved.'
          });
        }
        if (pendingReq.status === 'approved' && !pendingReq.activatedAt) {
          return res.status(403).json({
            error: 'Your access has been approved! Please check your email and click the setup link to create your password first.'
          });
        }
        if (pendingReq.status === 'rejected') {
          return res.status(403).json({
            error: 'Your access request was declined: ' + (pendingReq.rejectionReason || 'Contact your PMO administrator.')
          });
        }
      }
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Explicit local role testing uses real persisted accounts. It is disabled
    // in production and cannot be used by a remote network client.
    const localQuickLogin = process.env.NODE_ENV === 'development' && process.env.ENABLE_LOCAL_QUICK_LOGIN === 'true'
      && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
      && /^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(req.headers.host || '')
      && (!req.headers.origin || ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:' + (process.env.PORT || '5099'), 'http://127.0.0.1:' + (process.env.PORT || '5099')].includes(req.headers.origin))
      && Object.hasOwn(defaultUsersMap, cleanEmail) && user.is_verified === true;
    if (!localQuickLogin && (typeof password !== 'string' || !password || !user.password_hash)) return res.status(401).json({ error: 'Enter your email and password.' });
    if (password) {
      const pwdErr = validatePassword(password);
      if (pwdErr) {
        return res.status(400).json({ error: pwdErr });
      }

      if (user.is_verified === false) {
        return res.status(403).json({
          error: 'Your account is pending activation. Please complete setup via the email invitation.'
        });
      }

      if (user.password_hash) {
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
          return res.status(401).json({ error: 'Invalid email or password.' });
        }
      }
    }

    // Update last_login timestamp
    if (user.save) {
      user.last_login = new Date();
      await user.save().catch(() => {});
    }

    // Generate JWT session token
    const token = jwt.sign(
      { id: user.id, passwordVersion: user.password_hash.slice(-16) },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    setSessionCookie(res, token);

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
// 8. POST /logout — Clear Session Cookie
// =========================================================================
router.post('/logout', (req, res) => {
  res.clearCookie('pmo_token', { httpOnly: true, sameSite: 'lax' });
  res.clearCookie('token', { httpOnly: true, sameSite: 'lax' });
  return res.json({ success: true, message: 'Logged out successfully.' });
});

// =========================================================================
// 9. POST /forgot-password — Request Reset Link
// =========================================================================
router.post('/forgot-password', forgotPasswordLimiter, async (req, res) => {
  const { email } = req.body;

  const standardResponse = {
    success: true,
    message: 'If this email is registered, you will receive a password reset link.'
  };

  if (!email) return res.json(standardResponse);
  const cleanEmail = email.toLowerCase().trim();

  try {
    let user = await User.findOne({
      where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), cleanEmail)
    });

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
        id: 'prt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        userId: user.id,
        tokenHash,
        expiresAt
      });

      const emailResult = await sendResetEmail(cleanEmail, user.name, rawToken);
      if (!process.env.SMTP_HOST) {
        standardResponse.resetLink = emailResult && emailResult.link;
        standardResponse.previewUrl = emailResult && emailResult.previewUrl;
      }
    }

    return res.json(standardResponse);

  } catch (err) {
    console.error('[Auth API] Forgot password error:', err);
    return res.json(standardResponse);
  }
});

// =========================================================================
// 10. POST /reset-password — Set New Password via Reset Token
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

    return res.json({ success: true, message: 'Password reset successfully. Please log in with your new password.' });

  } catch (err) {
    console.error('[Auth API] Reset password exception:', err);
    return res.status(500).json({ error: 'Failed to reset password.' });
  }
});

// =========================================================================
// 11. GET /me — Current Authenticated User Session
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
      notificationPreferences: user.notificationPreferences || {},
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
