// ============================================================
// FILE: src/modules/samples/sample.routes.js
// ============================================================

const express = require('express');
const { verifyToken, requireRole } = require('../../auth/auth.middleware');
const {
  listSamplesController,
  initSamplesController,
  updateSampleController,
  overdueController,
} = require('./sample.controller');

// ── Nested under orders ───────────────────────────────────────
const orderRouter = express.Router({ mergeParams: true });

// GET  /api/orders/:orderId/samples  — all samples for an order
orderRouter.get(
  '/',
  verifyToken,
  requireRole('admin', 'merchandiser', 'production_manager', 'finance'),
  listSamplesController
);

// POST /api/orders/:orderId/samples  — initialize sample milestones for a line
orderRouter.post(
  '/',
  verifyToken,
  requireRole('admin', 'merchandiser'),
  initSamplesController
);

// ── Standalone sample routes ─────────────────────────────────
const sampleRouter = express.Router();

// PUT  /api/samples/:id  — update a sample milestone
sampleRouter.put(
  '/:id',
  verifyToken,
  requireRole('admin', 'merchandiser'),
  updateSampleController
);

// GET  /api/samples/overdue  — all overdue samples (dashboard widget)
sampleRouter.get(
  '/overdue',
  verifyToken,
  requireRole('admin', 'merchandiser', 'production_manager'),
  overdueController
);

module.exports = { orderRouter, sampleRouter };