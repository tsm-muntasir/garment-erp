// ============================================================
// FILE: src/auth/auth.routes.js  (CORRECTED)
// ============================================================
const express   = require('express');
const rateLimit = require('express-rate-limit');
const { pool, query: dbQuery } = require('../db/pool');
const {
  hashPassword,
  comparePassword,
  generateAccessToken,
  generateRefreshToken,
  validateRefreshToken,
  revokeRefreshToken,
} = require('./auth.service');
const { validateRegisterTenant, validateLogin } = require('./auth.validators');

const router = express.Router();

// ── Rate limiters ─────────────────────────────────────────────────────────────

const loginLimiter = rateLimit({
  windowMs:        15 * 60 * 1000,
  max:             20,          // generous for dev — tighten in production
  standardHeaders: true,
  legacyHeaders:   false,
  message:         { success: false, message: 'Too many login attempts. Try again in 15 minutes.' },
});

const registerLimiter = rateLimit({
  windowMs:        60 * 60 * 1000,
  max:             10,
  standardHeaders: true,
  legacyHeaders:   false,
  message:         { success: false, message: 'Too many registration attempts. Please try again later.' },
});

const refreshLimiter = rateLimit({
  windowMs:        15 * 60 * 1000,
  max:             30,
  standardHeaders: true,
  legacyHeaders:   false,
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function sanitizeUser(dbUser) {
  if (!dbUser) return null;
  const { password_hash, ...safeUser } = dbUser;
  return safeUser;
}

function extractMeta(req) {
  return {
    ip:        req.ip || req.connection?.remoteAddress,
    userAgent: req.headers['user-agent'] || null,
  };
}

// FIX: Helper to set the erp_logged_in flag cookie
// This is NOT httpOnly so Next.js middleware.ts can read it
// to decide whether to redirect to /login
function setLoggedInCookie(res, maxAgeMs = 8 * 60 * 60 * 1000) {
  res.cookie('erp_logged_in', '1', {
    maxAge:   maxAgeMs,
    httpOnly: false,      // must be readable by Next.js middleware
    sameSite: 'lax',
    secure:   process.env.NODE_ENV === 'production',
    path:     '/',
  });
}

function clearLoggedInCookie(res) {
  res.clearCookie('erp_logged_in', { path: '/' });
}

// ── POST /api/auth/register-tenant ────────────────────────────────────────────

router.post('/register-tenant', registerLimiter, validateRegisterTenant, async (req, res) => {
  const client = await pool.connect();
  try {
    const { tenantName, subdomain, planType, admin } = req.body;

    await client.query('BEGIN');

    const tenantResult = await client.query(
      `INSERT INTO tenants (name, subdomain, plan_type)
       VALUES ($1, $2, COALESCE($3::plan_type_enum, 'starter'::plan_type_enum))
       RETURNING id, name, subdomain, plan_type, is_active, created_at, updated_at`,
      [tenantName.trim(), subdomain.toLowerCase().trim(), planType || null],
    );
    const tenant = tenantResult.rows[0];

    const passwordHash = await hashPassword(admin.password);

    const userResult = await client.query(
      `INSERT INTO users (tenant_id, email, password_hash, full_name, role, is_active, is_deleted)
       VALUES ($1, lower($2), $3, $4, 'admin'::user_role_enum, TRUE, FALSE)
       RETURNING id, tenant_id, email, full_name, role, is_active, is_deleted,
                 last_login_at, created_at, updated_at`,
      [tenant.id, admin.email.trim(), passwordHash, admin.fullName.trim()],
    );
    const user = userResult.rows[0];

    await client.query('SELECT seed_default_uom($1::uuid, $2::uuid)', [tenant.id, user.id])
      .catch((e) => console.warn('seed_default_uom skipped:', e.message));

    const meta         = extractMeta(req);
    const accessToken  = generateAccessToken(user);
    const refreshToken = await generateRefreshToken(client, user, meta);

    await client.query('COMMIT');

    // Refresh token — httpOnly cookie (secure, not readable by JS)
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure:   process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge:   7 * 24 * 60 * 60 * 1000,
      path:     '/api/auth',
    });

    // FIX: Login flag cookie — readable by Next.js middleware for route guarding
    setLoggedInCookie(res);

    return res.status(201).json({
      success: true,
      tenant,
      user:        sanitizeUser(user),
      accessToken,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[register-tenant]', err.message);

    if (err.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'Subdomain or email already registered.',
      });
    }
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  } finally {
    client.release();
  }
});

// ── POST /api/auth/login ──────────────────────────────────────────────────────

router.post('/login', loginLimiter, validateLogin, async (req, res) => {
  const { subdomain, email, password } = req.body;

  // Dummy hash — prevents user enumeration via timing difference
  const DUMMY_HASH = '$2b$12$invalidhashfortimingprotectiononly000000000000000000000000';

  try {
    const result = await pool.query(
      `SELECT
         u.id, u.tenant_id, u.email, u.password_hash, u.full_name,
         u.role, u.is_active, u.is_deleted, u.last_login_at,
         u.created_at, u.updated_at,
         t.subdomain, t.is_active AS tenant_is_active
       FROM users u
       JOIN tenants t ON t.id = u.tenant_id
       WHERE t.subdomain  = lower($1)
         AND u.email      = lower($2)
         AND u.is_deleted = FALSE
       LIMIT 1`,
      [subdomain.trim(), email.trim()],
    );

    const user        = result.rows[0] || null;
    const hashToCheck = user ? user.password_hash : DUMMY_HASH;

    // Always run bcrypt — same cost whether user exists or not
    const passwordValid = await comparePassword(password, hashToCheck);

    if (!user || !passwordValid) {
      return res.status(401).json({ success: false, message: 'Invalid credentials.' });
    }

    if (!user.tenant_is_active) {
      return res.status(403).json({ success: false, message: 'Tenant account is inactive. Contact support.' });
    }

    if (!user.is_active) {
      return res.status(403).json({ success: false, message: 'User account is disabled.' });
    }

    // Update last login — fire and forget
    pool.query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id])
      .catch((e) => console.error('last_login_at update failed:', e.message));

    const meta         = extractMeta(req);
    const accessToken  = generateAccessToken(user);
    const refreshToken = await generateRefreshToken(pool, user, meta);

    // Refresh token — httpOnly cookie
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure:   process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge:   7 * 24 * 60 * 60 * 1000,
      path:     '/api/auth',
    });

    // FIX: Login flag cookie — readable by Next.js middleware for route guarding
    setLoggedInCookie(res);

    return res.json({
      success: true,
      user:        sanitizeUser(user),
      accessToken,
    });
  } catch (err) {
    console.error('[login]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
});

// ── POST /api/auth/refresh ────────────────────────────────────────────────────

router.post('/refresh', refreshLimiter, async (req, res) => {
  const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;

  if (!refreshToken) {
    return res.status(400).json({ success: false, message: 'Refresh token required.' });
  }

  try {
    const { user }        = await validateRefreshToken(pool, refreshToken);
    const meta            = extractMeta(req);
    const newAccessToken  = generateAccessToken(user);
    const newRefreshToken = await generateRefreshToken(pool, user, meta);

    res.cookie('refreshToken', newRefreshToken, {
      httpOnly: true,
      secure:   process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge:   7 * 24 * 60 * 60 * 1000,
      path:     '/api/auth',
    });

    // Refresh the flag cookie expiry too
    setLoggedInCookie(res);

    return res.json({ success: true, accessToken: newAccessToken });
  } catch (err) {
    console.error('[refresh]', err.message);
    res.clearCookie('refreshToken', { path: '/api/auth' });
    // FIX: also clear the login flag when refresh fails
    clearLoggedInCookie(res);
    return res.status(401).json({ success: false, message: 'Invalid or expired refresh token.' });
  }
});

// ── POST /api/auth/logout ─────────────────────────────────────────────────────

router.post('/logout', async (req, res) => {
  const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;

  // Always clear both cookies regardless of token validity
  res.clearCookie('refreshToken', { path: '/api/auth' });
  // FIX: clear the login flag so Next.js middleware redirects to /login
  clearLoggedInCookie(res);

  if (!refreshToken) {
    return res.json({ success: true, message: 'Logged out.' });
  }

  try {
    await revokeRefreshToken(pool, refreshToken);
    return res.json({ success: true, message: 'Logged out successfully.' });
  } catch (err) {
    console.error('[logout]', err.message);
    // Still return 200 — cookie is already cleared, logout is effective
    return res.json({ success: true, message: 'Logged out.' });
  }
});

// ── GET /api/auth/me ──────────────────────────────────────────────────────────

const { verifyToken } = require('./auth.middleware');

router.get('/me', verifyToken, (req, res) => {
  return res.json({
    success: true,
    data: {
      userId:   req.userId,
      tenantId: req.tenantId,
      role:     req.role,
      email:    req.email,
    },
  });
});

module.exports = router;