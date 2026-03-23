// ============================================================
// FILE: src/modules/orders/order.controller.js
// ============================================================

const Joi = require('joi');
const {
  listOrders,
  getOrderById,
  createOrder,
  updateOrder,
  changeOrderStatus,
  deleteOrder,
} = require('./order.service');

// ─── Validation schemas ───────────────────────────────────────────────────────

const listSchema = Joi.object({
  page:     Joi.number().integer().min(1).default(1),
  limit:    Joi.number().integer().min(1).max(100).default(20),
  buyerId:  Joi.string().uuid().optional(),
  status:   Joi.string()
    .valid('draft', 'confirmed', 'in_production', 'shipped', 'closed', 'cancelled')
    .optional(),
  dateFrom: Joi.string().isoDate().optional(),
  dateTo:   Joi.string().isoDate().optional(),
  search:   Joi.string().max(100).optional(),
});

const matrixCellSchema = Joi.object({
  size:     Joi.string().max(20).required(),
  colorId:  Joi.string().uuid().optional(),
  quantity: Joi.number().integer().min(0).required(),
});

const orderLineSchema = Joi.object({
  styleId:   Joi.string().uuid().required(),
  colorId:   Joi.string().uuid().required(),
  sizeSetId: Joi.string().uuid().required(),
  unitPrice: Joi.number().min(0).precision(4).required(),
  matrix:    Joi.array().items(matrixCellSchema).min(1).required(),
});

const createOrderSchema = Joi.object({
  buyerId:            Joi.string().uuid().required(),
  poNumber:           Joi.string().max(100).allow('', null).optional(),
  orderDate:          Joi.string().isoDate().optional(),
  shipDate:           Joi.string().isoDate().required(),
  paymentTerms:       Joi.string().valid('LC', 'TT', 'DP').optional(),
  shipmentTerms:      Joi.string().valid('FOB', 'CIF', 'CNF', 'EXW').optional(),
  destinationCountry: Joi.string().length(2).uppercase().allow(null, '').optional(),
  currency:           Joi.string().length(3).uppercase().optional(),
  notes:              Joi.string().max(2000).allow('', null).optional(),
  lines:              Joi.array().items(orderLineSchema).min(1).required(),
});

const updateOrderSchema = Joi.object({
  buyerId:            Joi.string().uuid().optional(),
  poNumber:           Joi.string().max(100).allow('', null).optional(),
  orderDate:          Joi.string().isoDate().optional(),
  shipDate:           Joi.string().isoDate().optional(),
  paymentTerms:       Joi.string().valid('LC', 'TT', 'DP').optional(),
  shipmentTerms:      Joi.string().valid('FOB', 'CIF', 'CNF', 'EXW').optional(),
  destinationCountry: Joi.string().length(2).uppercase().allow(null, '').optional(),
  currency:           Joi.string().length(3).uppercase().optional(),
  notes:              Joi.string().max(2000).allow('', null).optional(),
}).min(1);

const statusSchema = Joi.object({
  status:  Joi.string()
    .valid('confirmed', 'in_production', 'shipped', 'closed', 'cancelled')
    .required(),
  remarks: Joi.string().max(500).allow('', null).optional(),
});

const uuidSchema = Joi.string().uuid();

// ─── Helpers ──────────────────────────────────────────────────────────────────

function validateUUID(id) {
  return uuidSchema.validate(id).error;
}

function validationError(res, details) {
  return res.status(400).json({
    success: false,
    message: 'Validation failed.',
    errors:  details.map(d => ({
      field:   d.path.join('.'),
      message: d.message,
    })),
  });
}

// ─── Controllers ──────────────────────────────────────────────────────────────

async function listOrdersController(req, res) {
  const { error, value } = listSchema.validate(req.query, {
    abortEarly:    false,
    convert:       true,
    stripUnknown:  true,
  });
  if (error) return validationError(res, error.details);

  try {
    const result = await listOrders(
      req.tenantId,
      {
        buyerId:  value.buyerId,
        status:   value.status,
        dateFrom: value.dateFrom,
        dateTo:   value.dateTo,
        search:   value.search,
      },
      value.page,
      value.limit
    );
    return res.json({ success: true, data: result });
  } catch (err) {
    console.error('[listOrders]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

async function getOrderController(req, res) {
  if (validateUUID(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid order ID.' });
  }
  try {
    const order = await getOrderById(req.tenantId, req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }
    return res.json({ success: true, data: order });
  } catch (err) {
    console.error('[getOrder]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

async function createOrderController(req, res) {
  const { error, value } = createOrderSchema.validate(req.body, { abortEarly: false });
  if (error) return validationError(res, error.details);

  // Business rule: shipDate must be >= orderDate
  const orderDate = value.orderDate || new Date().toISOString().split('T')[0];
  if (value.shipDate < orderDate) {
    return res.status(400).json({
      success: false,
      message: 'Ship date must be on or after order date.',
    });
  }

  try {
    const order = await createOrder(req.tenantId, req.user?.id, value);
    return res.status(201).json({ success: true, data: order });
  } catch (err) {
    console.error('[createOrder]', err.message);
    // FK violation — buyer/style/color/size-set not found
    if (err.code === '23503') {
      return res.status(400).json({
        success: false,
        message: 'Invalid reference: buyer, style, color, or size set not found.',
      });
    }
    // Unique violation — duplicate style/color in lines
    if (err.code === '23505') {
      return res.status(409).json({
        success: false,
        message: 'Duplicate style/color combination in order lines.',
      });
    }
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

async function updateOrderController(req, res) {
  if (validateUUID(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid order ID.' });
  }
  const { error, value } = updateOrderSchema.validate(req.body, { abortEarly: false });
  if (error) return validationError(res, error.details);

  try {
    const order = await updateOrder(req.tenantId, req.params.id, value);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found or not in draft status.',
      });
    }
    return res.json({ success: true, data: order });
  } catch (err) {
    console.error('[updateOrder]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

async function changeStatusController(req, res) {
  if (validateUUID(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid order ID.' });
  }
  const { error, value } = statusSchema.validate(req.body, { abortEarly: false });
  if (error) return validationError(res, error.details);

  try {
    const order = await changeOrderStatus(
      req.tenantId,
      req.params.id,
      value.status,
      req.user?.id,
      req.user?.role,
      value.remarks
    );
    return res.json({ success: true, data: order });
  } catch (err) {
    console.error('[changeStatus]', err.message);
    if (err.status === 404) {
      return res.status(404).json({ success: false, message: err.message });
    }
    if (err.status === 422) {
      return res.status(422).json({ success: false, message: err.message });
    }
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

async function deleteOrderController(req, res) {
  if (validateUUID(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid order ID.' });
  }
  try {
    const deleted = await deleteOrder(req.tenantId, req.params.id);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: 'Order not found or cannot be deleted (only draft orders can be deleted).',
      });
    }
    return res.json({ success: true, message: 'Order deleted successfully.' });
  } catch (err) {
    console.error('[deleteOrder]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

module.exports = {
  listOrdersController,
  getOrderController,
  createOrderController,
  updateOrderController,
  changeStatusController,
  deleteOrderController,
};