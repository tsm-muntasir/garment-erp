// ============================================================
// FILE: src/auth/auth.middleware.js  (CORRECTED)
// ============================================================
const jwt = require('jsonwebtoken');

/**
 * verifyToken
 * Verifies the access token from Authorization: Bearer <token>
 * Attaches req.user = { id, tenantId, role, email }
 * Also attaches req.userId, req.tenantId, req.role, req.email
 * (flat properties needed by route controllers)
 */
function verifyToken(req, res, next) {
  const authHeader = req.headers['authorization'];

  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Authorization header missing or malformed.',
    });
  }

  const token  = authHeader.slice(7);
  const secret = process.env.JWT_ACCESS_SECRET;

  if (!secret) {
    console.error('[verifyToken] JWT_ACCESS_SECRET is not configured.');
    return res.status(500).json({
      success: false,
      message: 'Authentication configuration error.',
    });
  }

  try {
    const payload = jwt.verify(token, secret);
    const { userId, tenantId, role, email } = payload;

    // Validate required claims exist
    if (!userId || !tenantId || !role) {
      return res.status(401).json({
        success: false,
        message: 'Invalid token: missing required claims.',
      });
    }

    // FIX: attach both req.user object AND flat properties
    // req.user      — used by requirePermission()
    // req.userId    — used directly by controllers (orders, styles, costing, samples)
    // req.tenantId  — used directly by controllers
    // req.role      — used directly by requireRole() checks
    req.user     = { id: userId, tenantId, role, email };
    req.userId   = userId;    // ← ADDED
    req.tenantId = tenantId;
    req.role     = role;      // ← ADDED
    req.email    = email;

    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Access token expired.',
        code:    'TOKEN_EXPIRED',
      });
    }
    return res.status(401).json({
      success: false,
      message: 'Invalid access token.',
    });
  }
}

/**
 * requireRole(...roles)
 * Role-based access control middleware factory.
 * Must be used AFTER verifyToken.
 *
 * Usage: router.get('/admin', verifyToken, requireRole('admin'), handler)
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user?.role) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Insufficient permissions.',
      });
    }

    return next();
  };
}

/**
 * requirePermission(module, action)
 * Fine-grained permission check using the rbac.config.js matrix.
 * Must be used AFTER verifyToken.
 *
 * Usage: router.get('/styles', verifyToken, requirePermission('styles','read'), handler)
 */
const { canAccess } = require('./rbac.config');

function requirePermission(moduleName, action) {
  return (req, res, next) => {
    if (!req.user?.role) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
    }

    if (!canAccess(moduleName, action, req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `You do not have ${action} access to ${moduleName}.`,
      });
    }

    return next();
  };
}

module.exports = {
  verifyToken,
  requireRole,
  requirePermission,
};