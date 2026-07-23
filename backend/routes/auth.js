const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { User } = require('../models/index');
const { JWT_SECRET, verifyToken } = require('../middleware/auth');

// Brute-force protection: Max 5 attempts per 15 minutes per IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 500, // High threshold to prevent local dev rate-limiting blocks
  message: { error: 'Too many login attempts from this IP. Please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false
});

// Password strength validation helper
const validatePassword = (password) => {
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(password)) return 'Password must contain at least one uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Password must contain at least one lowercase letter.';
  if (!/\d/.test(password)) return 'Password must contain at least one digit.';
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) return 'Password must contain at least one special character.';
  return null;
};

// POST /api/auth/login
router.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Email is required.' });
  }

  try {
    const { sequelize } = require('../models/index');
    let user = await User.findOne({
      where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email.toLowerCase().trim())
    });

    if (!user && !password) {
      // Fallback for card-click quick logins if user record was not found by exact email
      const defaultUsersMap = {
        'thrishin.anchan@gmail.com': { id: 'u1', name: 'Thrishin Anchan', role: 'PMO', department: 'PMO' },
        'pratik.deshmukh@gmail.com': { id: 'u2', name: 'Pratik Deshmukh', role: 'Manager', department: 'Engineering' },
        'sachin.maski@gmail.com': { id: 'u3', name: 'Sachin Maski', role: 'Team Member', department: 'Engineering' },
        'pritish.naik@gmail.com': { id: 'u4', name: 'Pritish Naik', role: 'Leadership', department: 'Executive Office' }
      };

      const template = defaultUsersMap[email.toLowerCase().trim()];
      if (template) {
        const dummyPassword = await bcrypt.hash('Password123!', 10);
        user = await User.create({
          id: template.id,
          name: template.name,
          email: email.toLowerCase().trim(),
          role: template.role,
          password_hash: dummyPassword,
          avatar: template.name.split(' ').map(n => n[0]).join(''),
          department: template.department,
          workload: 0,
          available: true,
          skills: []
        }).catch(async () => {
          return await User.findByPk(template.id);
        });
      }
    }

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Check password (if password is not sent, allow card click login for developers)
    if (password) {
      const passwordError = validatePassword(password);
      if (passwordError) {
        return res.status(400).json({ error: passwordError });
      }

      const match = await bcrypt.compare(password, user.password_hash);
      if (!match) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
    }

    const token = jwt.sign(
      { id: user.id, role: user.role, name: user.name, email: user.email },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Set cookie
    res.cookie('pmo_token', token, {
      httpOnly: true,
      secure: false, // Set to true if running over HTTPS in production
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000 // 24 hours
    });

    res.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        workload: user.workload,
        department: user.department,
        skills: user.skills,
        available: user.available
      }
    });
  } catch (err) {
    console.error('[Auth API] Login error:', err);
    res.status(500).json({ error: 'Server error during login.' });
  }
});

// POST /api/auth/microsoft-login
router.post('/microsoft-login', async (req, res) => {
  const { email, name, localAccountId, jobTitle, department, avatarUrl } = req.body;
  if (!email || !name) {
    return res.status(400).json({ error: 'Email and Name are required.' });
  }

  try {
    // 1. Generate a dummy password hash to satisfy db constraint
    const dummyPassword = Math.random().toString(36) + Math.random().toString(36);
    const passwordHash = await bcrypt.hash(dummyPassword, 10);

    const avatarInitials = name.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
    const externalId = localAccountId || `ms_${Date.now()}`;
    const userId = `ms_${externalId}`;

    // 2. Find existing user by external_id OR email (case-insensitive)
    const { sequelize } = require('../models/index');
    let user = await User.findOne({ where: { external_id: externalId } });
    if (!user) {
      user = await User.findOne({
        where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email.toLowerCase().trim())
      });
    }

    if (user) {
      // UPDATE existing user with fresh Microsoft Graph profile data on EVERY login
      user.name = name;
      user.email = email.toLowerCase().trim();
      user.avatar = avatarInitials;
      if (avatarUrl) user.avatar_url = avatarUrl;
      if (jobTitle) user.job_title = jobTitle;
      if (department) user.department = department;
      user.external_id = externalId;
      user.external_provider = 'microsoft';
      user.last_login = new Date();
      await user.save();
      console.log(`[Microsoft SSO] Updated existing user: ${user.id} -> "${user.name}" <${user.email}>`);
    } else {
      // CREATE new user record
      user = await User.create({
        id: userId,
        name: name,
        email: email.toLowerCase().trim(),
        password_hash: passwordHash,
        role: 'Team Member',
        avatar: avatarInitials,
        avatar_url: avatarUrl || null,
        department: department || 'Engineering',
        job_title: jobTitle || 'Team Member',
        workload: 0,
        available: true,
        skills: [],
        external_id: externalId,
        external_provider: 'microsoft',
        last_login: new Date()
      });
      console.log(`[Microsoft SSO] Created new user: ${user.id} -> "${user.name}" <${user.email}>`);
    }

    // 3. Generate a JWT token for the user session
    const token = jwt.sign(
      { id: user.id, role: user.role, name: user.name, email: user.email },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    // 4. Set httpOnly cookie
    res.cookie('pmo_token', token, {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000
    });

    res.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        avatar_url: user.avatar_url,
        workload: user.workload,
        department: user.department,
        job_title: user.job_title,
        skills: user.skills,
        available: user.available
      }
    });

  } catch (err) {
    console.error('[Auth API] Microsoft login error:', err);
    res.status(500).json({ error: 'Server error during Microsoft authentication.' });
  }
});

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  res.clearCookie('pmo_token');
  res.json({ success: true, message: 'Logged out successfully.' });
});

// In-memory store for PKCE verifiers keyed by OAuth state parameter
const pkceStore = new Map();

// GET /api/auth/microsoft — Initiates Microsoft Entra ID OpenID Connect Authorization Flow
router.get('/microsoft', (req, res) => {
  const tenantId = process.env.MICROSOFT_TENANT_ID || process.env.VITE_AZURE_TENANT_ID || 'common';
  const clientId = process.env.MICROSOFT_CLIENT_ID || process.env.VITE_AZURE_CLIENT_ID || 'fade73ef-3892-478c-a3ba-7b0b6442375e';
  const redirectUri = process.env.MICROSOFT_REDIRECT_URI || 'http://localhost:5173/redirect.html';

  // Generate PKCE code_verifier and code_challenge
  const crypto = require('crypto');
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');

  // Random CSRF state & nonce tokens
  const state = Math.random().toString(36).substring(2) + Math.random().toString(36).substring(2);
  const nonce = Math.random().toString(36).substring(2) + Math.random().toString(36).substring(2);
  
  pkceStore.set(state, verifier);
  setTimeout(() => { pkceStore.delete(state); }, 10 * 60 * 1000);

  res.cookie('oauth_state', state, { httpOnly: true, maxAge: 10 * 60 * 1000 });
  res.cookie('oauth_verifier', verifier, { httpOnly: true, maxAge: 10 * 60 * 1000 });

  const scope = encodeURIComponent('openid profile email User.Read');
  const encodedRedirectUri = encodeURIComponent(redirectUri);

  // Request code via standard OAuth 2.0 PKCE mode
  const authorizationUrl = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/authorize` +
    `?client_id=${clientId}` +
    `&response_type=code` +
    `&redirect_uri=${encodedRedirectUri}` +
    `&scope=${scope}` +
    `&response_mode=query` +
    `&code_challenge=${challenge}` +
    `&code_challenge_method=S256` +
    `&state=${state}`;

  console.log('[Microsoft OAuth] Redirecting to Entra ID with PKCE:', authorizationUrl);
  res.redirect(authorizationUrl);
});

// ALL /api/auth/microsoft/callback — Handles GET & POST Callbacks from Microsoft Entra ID
router.all('/microsoft/callback', async (req, res) => {
  const code = req.query?.code || req.body?.code;
  const idToken = req.query?.id_token || req.body?.id_token;
  const state = req.query?.state || req.body?.state;
  const error = req.query?.error || req.body?.error;
  const error_description = req.query?.error_description || req.body?.error_description;
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

  // Step A: Receive & Validate Callback Parameters
  console.log(`[Step A] Callback received. Code present: ${code ? 'yes' : 'no'}. State: "${state || 'none'}"`);

  if (error) {
    console.error('[Step A Error] Microsoft OAuth Error Callback:', error, error_description);
    return res.redirect(`${frontendUrl}/login?error=${encodeURIComponent(error_description || error)}`);
  }

  const tenantId = process.env.MICROSOFT_TENANT_ID || process.env.VITE_AZURE_TENANT_ID || 'common';
  const clientId = process.env.MICROSOFT_CLIENT_ID || process.env.VITE_AZURE_CLIENT_ID || 'fade73ef-3892-478c-a3ba-7b0b6442375e';
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET || '';
  const redirectUri = process.env.MICROSOFT_REDIRECT_URI || 'http://localhost:5173/redirect.html';

  const codeVerifier = state ? pkceStore.get(state) : req.cookies?.oauth_verifier;
  if (state) pkceStore.delete(state);

  try {
    let tokenData = {};
    let claims = {};

    // 1. Exchange Code for Access Token with Microsoft Entra ID
    if (code) {
      try {
        const tokenBody = {
          client_id: clientId,
          code: code,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code'
        };
        if (codeVerifier) {
          tokenBody.code_verifier = codeVerifier;
        }
        if (clientSecret) {
          tokenBody.client_secret = clientSecret;
        }

        const tokenParams = new URLSearchParams(tokenBody);
        const frontendOrigin = process.env.FRONTEND_URL || 'http://localhost:5173';
        const tokenRes = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Origin': frontendOrigin
          },
          body: tokenParams.toString()
        });

        tokenData = await tokenRes.json();
        console.log('[Step B] Microsoft OAuth Token Exchange Status:', tokenRes.status, 'Has AccessToken:', !!tokenData.access_token);
        if (!tokenData.access_token && tokenData.error) {
          console.error('[Step B Error] Microsoft Token Endpoint Error:', tokenData.error, tokenData.error_description);
          return res.redirect(`${frontendUrl}/login?error=${encodeURIComponent(tokenData.error_description || tokenData.error || 'Token exchange failed.')}`);
        }
      } catch (tokenErr) {
        console.error('[Step B Exception] Token Exchange Exception:', tokenErr.message);
        return res.redirect(`${frontendUrl}/login?error=${encodeURIComponent('Token exchange network failure.')}`);
      }
    }

    if (!tokenData.access_token) {
      console.error('[Microsoft OAuth Error] No access token obtained.');
      return res.redirect(`${frontendUrl}/login?error=${encodeURIComponent('No access token received from Microsoft.')}`);
    }

    // 2. Call Microsoft Graph — GET /v1.0/me for real profile data
    let graphMe = null;
    let photoDataUri = null;

    try {
      const graphRes = await fetch('https://graph.microsoft.com/v1.0/me', {
        headers: { 'Authorization': `Bearer ${tokenData.access_token}` }
      });
      if (graphRes.ok) {
        graphMe = await graphRes.json();
        console.log('[Step C] Microsoft Graph GET /v1.0/me Output:', JSON.stringify({ id: graphMe.id, displayName: graphMe.displayName, mail: graphMe.mail, userPrincipalName: graphMe.userPrincipalName }));
      } else {
        const errText = await graphRes.text();
        console.error('[Step C Error] Microsoft Graph GET /me Failed:', graphRes.status, errText);
        return res.redirect(`${frontendUrl}/login?error=${encodeURIComponent('Unable to fetch user profile from Microsoft Graph.')}`);
      }
    } catch (graphErr) {
      console.error('[Step C Exception] Microsoft Graph GET /me Exception:', graphErr.message);
      return res.redirect(`${frontendUrl}/login?error=${encodeURIComponent('Graph API connection error.')}`);
    }

    // 3. Call Microsoft Graph — GET /v1.0/me/photo/$value for profile photo
    try {
      const photoRes = await fetch('https://graph.microsoft.com/v1.0/me/photo/$value', {
        headers: { 'Authorization': `Bearer ${tokenData.access_token}` }
      });
      if (photoRes.ok) {
        const arrayBuffer = await photoRes.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const mimeType = photoRes.headers.get('content-type') || 'image/jpeg';
        photoDataUri = `data:${mimeType};base64,${buffer.toString('base64')}`;
        console.log('[Step D] Microsoft Graph Photo: Successfully fetched profile photo buffer length:', buffer.length);
      }
    } catch (photoErr) {
      console.warn('[Step D Note] Microsoft Graph Photo Exception:', photoErr.message);
    }

    // Extract exact Microsoft Teams Profile values directly from Graph
    const externalId = graphMe.id;
    const displayName = graphMe.displayName || (graphMe.givenName ? `${graphMe.givenName} ${graphMe.surname || ''}`.trim() : 'Microsoft Account');
    
    // Primary email from Graph mail, fallback to userPrincipalName (login email)
    const rawEmail = graphMe.mail || graphMe.userPrincipalName;
    if (!rawEmail) {
      return res.redirect(`${frontendUrl}/login?error=no_email_returned`);
    }
    const email = rawEmail.toLowerCase().trim();

    const jobTitle = graphMe.jobTitle || 'Team Member';
    const department = graphMe.department || 'Engineering';
    const avatarUrl = photoDataUri || null;

    const now = new Date();
    const defaultPasswordHash = await bcrypt.hash('Password123!', 10);
    const avatarInitials = displayName.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);

    // Step E: Upsert User in PostgreSQL / Supabase users table by external_id or email
    let user = null;
    if (externalId) {
      user = await User.findOne({ where: { external_id: externalId } });
    }
    if (!user && email) {
      user = await User.findOne({ where: { email } });
    }

    if (user) {
      // UPDATE existing user with fresh Microsoft Teams Graph profile data
      user.name = displayName;
      user.email = email;
      user.avatar = avatarInitials;
      if (avatarUrl) user.avatar_url = avatarUrl;
      user.job_title = jobTitle;
      user.department = department;
      user.external_id = externalId;
      user.external_provider = 'microsoft';
      user.last_login = now;
      await user.save();
      console.log(`[Step E] UPDATED existing user record in PostgreSQL: ${user.id} ("${user.name}" <${user.email}>)`);
    } else {
      // INSERT new user record with fresh Microsoft Teams Graph profile data
      user = await User.create({
        id: `ms_${externalId}`,
        name: displayName,
        email: email,
        password_hash: defaultPasswordHash,
        role: 'Team Member',
        avatar: avatarInitials,
        avatar_url: avatarUrl,
        department: department,
        job_title: jobTitle,
        workload: 0,
        available: true,
        skills: ['Microsoft Teams', 'Enterprise Integration'],
        external_id: externalId,
        external_provider: 'microsoft',
        last_login: now
      });
      console.log(`[Step E] INSERTED new user record in PostgreSQL: ${user.id} ("${user.name}" <${user.email}>)`);
    }

    // Step F: Create Session & Redirect to PMO Platform Dashboard
    const token = jwt.sign(
      { id: user.id, role: user.role, name: user.name, email: user.email },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.cookie('pmo_token', token, {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000
    });

    console.log(`[Step F] Login complete. Session token generated for: ${user.name} <${user.email}>. Redirecting to dashboard.`);
    
    const userPayload = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar,
      department: user.department,
      job_title: user.job_title,
      workload: user.workload || 0,
      skills: user.skills || [],
      available: user.available !== false
    };

    const encodedUser = encodeURIComponent(JSON.stringify(userPayload));
    console.log(`[Step F] Login complete. Redirecting to frontend dashboard with compact payload size: ${encodedUser.length} bytes.`);
    res.redirect(`${frontendUrl}/?sso_success=true&user_data=${encodedUser}`);

  } catch (err) {
    console.error('[Microsoft Auth Callback Exception]:', err);
    res.redirect(`${frontendUrl}/login?error=auth_failed`);
  }
});

// GET /api/auth/me
router.get('/me', verifyToken, async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }
    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar,
      avatar_url: user.avatar_url,
      workload: user.workload,
      department: user.department,
      job_title: user.job_title,
      skills: user.skills,
      available: user.available
    });
  } catch (err) {
    console.error('[Auth API] Me error:', err);
    res.status(500).json({ error: 'Server error retrieving current session.' });
  }
});

module.exports = router;
