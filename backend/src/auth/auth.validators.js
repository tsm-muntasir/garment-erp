// ============================================================
// FILE: src/auth/auth.validators.js  (NEW — was missing entirely)
// ============================================================
/**
 * FIX 4 / FIX 9: Input validation middleware.
 * The original code had NO input validation beyond null checks.
 * This file adds structured validation for all auth endpoints.
 *
 * Uses express-validator (install: npm i express-validator)
 */
const { body, validationResult } = require('express-validator');

// ── Shared middleware to handle validation errors ────────────
function handleValidation(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed.',
      errors:  errors.array().map((e) => ({ field: e.path, message: e.msg })),
    });
  }
  return next();
}

// ── Password strength rules (shared) ────────────────────────
const passwordRules = body('admin.password')
  .isLength({ min: 8, max: 128 })
  .withMessage('Password must be 8–128 characters.')
  .matches(/[A-Z]/)
  .withMessage('Password must contain at least one uppercase letter.')
  .matches(/[a-z]/)
  .withMessage('Password must contain at least one lowercase letter.')
  .matches(/[0-9]/)
  .withMessage('Password must contain at least one number.')
  .matches(/[^A-Za-z0-9]/)
  .withMessage('Password must contain at least one special character.');

// ── POST /register-tenant ────────────────────────────────────
const validateRegisterTenant = [
  body('tenantName')
    .trim()
    .notEmpty().withMessage('tenantName is required.')
    .isLength({ max: 100 }).withMessage('tenantName must be ≤ 100 characters.'),

  body('subdomain')
    .trim()
    .notEmpty().withMessage('subdomain is required.')
    .isLength({ min: 3, max: 63 }).withMessage('subdomain must be 3–63 characters.')
    .matches(/^[a-z0-9-]+$/).withMessage('subdomain may only contain lowercase letters, numbers, and hyphens.')
    .not().matches(/^-|-$/).withMessage('subdomain cannot start or end with a hyphen.'),

  body('planType')
    .optional()
    .isIn(['starter', 'professional', 'enterprise'])
    .withMessage('planType must be starter, professional, or enterprise.'),

  body('admin.fullName')
    .trim()
    .notEmpty().withMessage('admin.fullName is required.')
    .isLength({ max: 100 }).withMessage('admin.fullName must be ≤ 100 characters.'),

  body('admin.email')
    .trim()
    .notEmpty().withMessage('admin.email is required.')
    .isEmail().withMessage('admin.email must be a valid email address.')
    .normalizeEmail()
    .isLength({ max: 255 }).withMessage('admin.email must be ≤ 255 characters.'),

  passwordRules,

  handleValidation,
];

// ── POST /login ──────────────────────────────────────────────
const validateLogin = [
  body('subdomain')
    .trim()
    .notEmpty().withMessage('subdomain is required.')
    .isLength({ max: 63 }).withMessage('subdomain too long.'),

  body('email')
    .trim()
    .notEmpty().withMessage('email is required.')
    .isEmail().withMessage('email must be valid.')
    .normalizeEmail()
    .isLength({ max: 255 }),

  body('password')
    .notEmpty().withMessage('password is required.')
    .isLength({ max: 128 }).withMessage('password too long.'),

  handleValidation,
];

module.exports = {
  validateRegisterTenant,
  validateLogin,
};