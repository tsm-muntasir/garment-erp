// ============================================================
// FILE: src/auth/auth.service.js  (CORRECTED)
// ============================================================
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { pool: db, query } = require('../db/pool');
/**
 * hashPassword(password)
 * BCrypt with salt rounds from env (default 12).
 */
async function hashPassword(password) {
  const rounds = parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 12;
  return bcrypt.hash(password, rounds);
}

/**
 * comparePassword(plain, hash)
 * Returns boolean.
 */
async function comparePassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

/**
 * generateAccessToken(user)
 * Payload: { userId, tenantId, role, email }
 * Expires: 15 minutes (short-lived, stateless)
 */
function generateAccessToken(user) {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) throw new Error('JWT_ACCESS_SECRET is not configured.');

  return jwt.sign(
    {
      userId:   user.id,
      tenantId: user.tenant_id || user.tenantId,
      role:     user.role,
      email:    user.email,
    },
    secret,
    { expiresIn: '15m' },
  );
}

/**
 * hashRefreshToken(token)
 * SHA-256 of raw token. Raw token is NEVER stored in DB.
 */
function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * generateRefreshToken(dbClientOrPool, user)
 *
 * FIX 1 (SECURITY): Added token rotation — each call to this function
 * revokes ALL previous refresh tokens for this user before inserting
 * the new one. This prevents stolen tokens from remaining valid after
 * any new login or token refresh.
 *
 * FIX 2 (SECURITY): Added device/IP metadata parameter for audit trail.
 * Pass { ip, userAgent } as third argument where available.
 *
 * @param {object} dbClientOrPool  - pg Pool or Client
 * @param {object} user            - { id, tenant_id, role, email }
 * @param {object} [meta]          - { ip, userAgent } — optional, for audit
 * @returns {string} raw JWT refresh token
 */
async function generateRefreshToken(dbClientOrPool, user, meta = {}) {
  const secret = process.env.JWT_REFRESH_SECRET;
  if (!secret) throw new Error('JWT_REFRESH_SECRET is not configured.');

  if (typeof dbClientOrPool.query !== 'function') {
    throw new Error('Invalid database client provided to generateRefreshToken.');
  }

  const token = jwt.sign(
    {
      userId:   user.id,
      tenantId: user.tenant_id || user.tenantId,
      role:     user.role,
      email:    user.email,
    },
    secret,
    { expiresIn: '7d' },
  );

  const decoded   = jwt.decode(token);
  const expiresAt = decoded?.exp ? new Date(decoded.exp * 1000) : null;
  const tokenHash = hashRefreshToken(token);

  // FIX 1: Revoke all previous non-expired tokens for this user
  // Prevents multiple valid refresh tokens existing simultaneously
  await dbClientOrPool.query(
    `UPDATE refresh_tokens
     SET is_revoked = TRUE
     WHERE user_id = $1
       AND is_revoked = FALSE
       AND expires_at > NOW()`,
    [user.id],
  );

  await dbClientOrPool.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [user.id, tokenHash, expiresAt, meta.ip || null, meta.userAgent || null],
  );

  return token;
}

/**
 * validateRefreshToken(dbClientOrPool, token, options)
 *
 * FIX 3 (SECURITY): skipRevokedCheck removed from the public API.
 * The logout route previously called this with skipRevokedCheck:true
 * which means a ALREADY-REVOKED token could be used to trigger logout
 * again — harmless but semantically wrong and a footgun.
 * Logout now uses a dedicated revokeRefreshToken() function instead.
 *
 * @returns { user, tokenHash, decoded }
 */
async function validateRefreshToken(dbClientOrPool, token) {
  const secret = process.env.JWT_REFRESH_SECRET;
  if (!secret) throw new Error('JWT_REFRESH_SECRET is not configured.');

  if (typeof dbClientOrPool.query !== 'function') {
    throw new Error('Invalid database client provided to validateRefreshToken.');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, secret);
  } catch {
    throw new Error('Invalid or expired refresh token.');
  }

  const tokenHash = hashRefreshToken(token);

  const result = await dbClientOrPool.query(
    `SELECT id, user_id, token_hash, expires_at, is_revoked
     FROM refresh_tokens
     WHERE user_id    = $1
       AND token_hash = $2
       AND is_revoked = FALSE
     LIMIT 1`,
    [decoded.userId, tokenHash],
  );

  if (!result || result.rowCount === 0) {
    throw new Error('Refresh token not found or revoked.');
  }

  const row = result.rows[0];
  if (row.expires_at && row.expires_at <= new Date()) {
    throw new Error('Refresh token has expired.');
  }

  return {
    user: {
      id:        decoded.userId,
      tenant_id: decoded.tenantId,
      role:      decoded.role,
      email:     decoded.email,
    },
    tokenHash,
    decoded,
  };
}

/**
 * revokeRefreshToken(dbClientOrPool, token)
 *
 * FIX 3 (cont): New dedicated revocation function used by /logout.
 * Does NOT require the token to be non-revoked — idempotent by design.
 * Returns true if a row was updated, false if already revoked or not found.
 */
async function revokeRefreshToken(dbClientOrPool, token) {
  const secret = process.env.JWT_REFRESH_SECRET;
  if (!secret) throw new Error('JWT_REFRESH_SECRET is not configured.');

  // Still verify JWT signature — reject forged tokens even on logout
  let decoded;
  try {
    decoded = jwt.verify(token, secret);
  } catch {
    throw new Error('Invalid token signature.');
  }

  const tokenHash = hashRefreshToken(token);

  const result = await dbClientOrPool.query(
    `UPDATE refresh_tokens
     SET is_revoked = TRUE
     WHERE user_id    = $1
       AND token_hash = $2
     RETURNING id`,
    [decoded.userId, tokenHash],
  );

  return result.rowCount > 0;
}

module.exports = {
  hashPassword,
  comparePassword,
  generateAccessToken,
  generateRefreshToken,
  validateRefreshToken,
  revokeRefreshToken,   // new export
};