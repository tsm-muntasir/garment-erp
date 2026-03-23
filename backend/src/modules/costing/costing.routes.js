// ============================================================
// FILE: src/modules/costing/costing.routes.js
// ============================================================

const express      = require('express');
const { verifyToken, requireRole } = require('../../auth/auth.middleware'); // FIX: requirePermission → requireRole
const {
  getSheetController,
  createSheetController,
  updateSheetController,
  addLineController,
  updateLineController,
  deleteLineController,
  getSummaryController,
} = require('./costing.controller');

// ── Nested under orders (order-line scoped) ───────────────────────────────────
// Mounted at: /api/orders/:orderId/lines/:lineId/costing
const orderRouter = express.Router({ mergeParams: true });

// GET  /api/orders/:orderId/lines/:lineId/costing
orderRouter.get(
  '/',
  verifyToken,
  requireRole('admin', 'merchandiser', 'finance'),
  getSheetController
);

// POST /api/orders/:orderId/lines/:lineId/costing
orderRouter.post(
  '/',
  verifyToken,
  requireRole('admin', 'merchandiser'),
  createSheetController
);

// ── Standalone costing routes ─────────────────────────────────────────────────
// Mounted at: /api/costing
const costingRouter = express.Router();

// PUT    /api/costing/:id
costingRouter.put(
  '/:id',
  verifyToken,
  requireRole('admin', 'merchandiser'),
  updateSheetController
);

// POST   /api/costing/:id/lines
costingRouter.post(
  '/:id/lines',
  verifyToken,
  requireRole('admin', 'merchandiser'),
  addLineController
);

// PUT    /api/costing/:id/lines/:lineId
costingRouter.put(
  '/:id/lines/:lineId',
  verifyToken,
  requireRole('admin', 'merchandiser'),
  updateLineController
);

// DELETE /api/costing/:id/lines/:lineId
costingRouter.delete(
  '/:id/lines/:lineId',
  verifyToken,
  requireRole('admin', 'merchandiser'),
  deleteLineController
);

// GET    /api/costing/:id/summary
costingRouter.get(
  '/:id/summary',
  verifyToken,
  requireRole('admin', 'merchandiser', 'finance'),
  getSummaryController
);

module.exports = { orderRouter, costingRouter };