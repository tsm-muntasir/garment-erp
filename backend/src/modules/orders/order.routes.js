// ============================================================
// FILE: src/modules/orders/order.routes.js
// ============================================================

const express      = require('express');
const { verifyToken, requireRole } = require('../../auth/auth.middleware');
const {
  listOrdersController,
  getOrderController,
  createOrderController,
  updateOrderController,
  changeStatusController,
  deleteOrderController,
} = require('./order.controller');

const router = express.Router();

// GET /api/orders — list with filters + pagination
router.get(
  '/',
  //verifyToken,
  requireRole('admin', 'merchandiser', 'finance', 'production_manager'),
  listOrdersController
);

// GET /api/orders/:id — full order detail
router.get(
  '/:id',
  verifyToken,
  requireRole('admin', 'merchandiser', 'finance', 'production_manager'),
  getOrderController
);

// POST /api/orders — create order
router.post(
  '/',
  verifyToken,
  requireRole('admin', 'merchandiser'),
  createOrderController
);

// PUT /api/orders/:id — update order header (draft only)
router.put(
  '/:id',
  verifyToken,
  requireRole('admin', 'merchandiser'),
  updateOrderController
);

// PATCH /api/orders/:id/status — status transition
router.patch(
  '/:id/status',
  verifyToken,
  requireRole('admin', 'merchandiser'),
  changeStatusController
);

// DELETE /api/orders/:id — soft delete (draft only)
router.delete(
  '/:id',
  verifyToken,
  requireRole('admin'),
  deleteOrderController
);

module.exports = router;