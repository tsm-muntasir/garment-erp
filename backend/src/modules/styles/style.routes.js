// ============================================================
// FILE: src/modules/styles/style.routes.js  (CORRECTED)
// ============================================================

const express = require('express');
const { verifyToken, requirePermission } = require('../../auth/auth.middleware');
// FIX 1: Use requirePermission (fine-grained) instead of requireRole (coarse).
// requireRole('admin','merchandiser') would silently allow admin on routes
// that should be role-restricted. requirePermission uses the rbac.config.js
// matrix, which is the single source of truth for access control.

const {
  listStyles,
  getStyle,
  createStyleController,
  updateStyleController,
  deleteStyleController,
  getBOMController,
  addBOMLineController,
  updateBOMLineController,
  deleteBOMLineController,
} = require('./style.controller');

const router = express.Router();

// FIX 2: Routes must NOT include the /api/styles prefix.
// Express mounts this router at /api/styles in app.js.
// Including the prefix here means routes become /api/styles/api/styles/:id.
// Route paths are relative to the mount point.

// ── Style CRUD ───────────────────────────────────────────────

// GET /api/styles  — list with pagination + filters
// Accessible to: admin, merchandiser, production_manager (styles:read in rbac)
router.get(
  '/',
  verifyToken,
  requirePermission('styles', 'read'),
  listStyles,
);

// GET /api/styles/:id  — single style with colorways + active BOM
router.get(
  '/:id',
  verifyToken,
  requirePermission('styles', 'read'),
  getStyle,
);

// POST /api/styles  — create new style
// FIX 3: createStyle was missing requireRole entirely in the PUT route (see below).
// Here it was correct but switched to requirePermission for consistency.
router.post(
  '/',
  verifyToken,
  requirePermission('styles', 'write'),
  createStyleController,
);

// PUT /api/styles/:id  — update style fields
// FIX 4 (SECURITY): The original PUT /api/styles/:id had NO role/permission
// middleware at all — any authenticated user could update any style.
// This must be restricted to styles:write roles.
router.put(
  '/:id',
  verifyToken,
  requirePermission('styles', 'write'),
  updateStyleController,
);

// DELETE /api/styles/:id  — soft delete
// FIX 5: requireRole('admin') is correct but switched to requirePermission
// for consistency with the rest of the routes. styles:delete = admin only
// per rbac.config.js.
router.delete(
  '/:id',
  verifyToken,
  requirePermission('styles', 'delete'),
  deleteStyleController,
);

// ── BOM sub-resource ─────────────────────────────────────────

// GET /api/styles/:id/bom  — get active BOM with lines
router.get(
  '/:id/bom',
  verifyToken,
  requirePermission('styles', 'read'),
  getBOMController,
);

// POST /api/styles/:id/bom  — add a BOM line
// FIX 6 (SECURITY): No permission middleware on addBOMLine.
// Any authenticated user could add lines to any style's BOM.
router.post(
  '/:id/bom',
  verifyToken,
  requirePermission('styles', 'write'),
  addBOMLineController,
);

// PUT /api/styles/:id/bom/:lineId  — update a BOM line
// FIX 7 (SECURITY): No permission middleware on updateBOMLine.
router.put(
  '/:id/bom/:lineId',
  verifyToken,
  requirePermission('styles', 'write'),
  updateBOMLineController,
);

// DELETE /api/styles/:id/bom/:lineId  — soft-delete a BOM line
// FIX 8 (SECURITY): No permission middleware on deleteBOMLine.
router.delete(
  '/:id/bom/:lineId',
  verifyToken,
  requirePermission('styles', 'write'),   // write, not delete — BOM lines are not top-level records
  deleteBOMLineController,
);

module.exports = router;