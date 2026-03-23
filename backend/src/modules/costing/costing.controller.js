// ============================================================
// FILE: src/modules/costing/costing.controller.js
// ============================================================

const Joi = require('joi');
const {
  getCostingSheet,
  getCostingSheetById,
  createCostingSheet,
  updateCostingSheet,
  addCostLine,
  updateCostLine,
  deleteCostLine,
  getCostingSummary,
} = require('./costing.service');

// ─── Schemas ──────────────────────────────────────────────────────────────────

const costLineSchema = Joi.object({
  section:     Joi.string().valid('fabric','trim','cm','overhead','other').required(),
  description: Joi.string().min(1).max(500).required(),
  unitCost:    Joi.number().min(0).precision(4).required(),
  quantity:    Joi.number().min(0).precision(5).required(),
  sortOrder:   Joi.number().integer().optional(),
});

const createSheetSchema = Joi.object({
  fabricCost:   Joi.number().min(0).precision(4).optional(),
  trimCost:     Joi.number().min(0).precision(4).optional(),
  cmCost:       Joi.number().min(0).precision(4).optional(),
  overheadCost: Joi.number().min(0).precision(4).optional(),
  freightCost:  Joi.number().min(0).precision(4).optional(),
  targetFob:    Joi.number().min(0).precision(4).optional(),
  actualFob:    Joi.number().min(0).precision(4).allow(null).optional(),
  lines:        Joi.array().items(costLineSchema).optional(),
});

const updateSheetSchema = Joi.object({
  fabricCost:   Joi.number().min(0).precision(4).optional(),
  trimCost:     Joi.number().min(0).precision(4).optional(),
  cmCost:       Joi.number().min(0).precision(4).optional(),
  overheadCost: Joi.number().min(0).precision(4).optional(),
  freightCost:  Joi.number().min(0).precision(4).optional(),
  targetFob:    Joi.number().min(0).precision(4).optional(),
  actualFob:    Joi.number().min(0).precision(4).allow(null).optional(),
  status:       Joi.string().valid('draft','approved').optional(),
}).min(1);

const updateCostLineSchema = Joi.object({
  description: Joi.string().min(1).max(500).optional(),
  unitCost:    Joi.number().min(0).precision(4).optional(),
  quantity:    Joi.number().min(0).precision(5).optional(),
  sortOrder:   Joi.number().integer().optional(),
}).min(1);

const uuidSchema = Joi.string().uuid();

// ─── Helpers ──────────────────────────────────────────────────────────────────

function badUUID(id) { return !!uuidSchema.validate(id).error; }

function valErr(res, details) {
  return res.status(400).json({
    success: false,
    message: 'Validation failed.',
    errors:  details.map(d => ({ field: d.path.join('.'), message: d.message })),
  });
}

// ─── Controllers ─────────────────────────────────────────────────────────────

// GET /api/orders/:orderId/lines/:lineId/costing
async function getSheetController(req, res) {
  if (badUUID(req.params.lineId)) {
    return res.status(400).json({ success: false, message: 'Invalid line ID.' });
  }
  try {
    const sheet = await getCostingSheet(req.tenantId, req.params.lineId);
    if (!sheet) {
      return res.status(404).json({ success: false, message: 'No costing sheet found for this order line.' });
    }
    return res.json({ success: true, data: sheet });
  } catch (err) {
    console.error('[getSheet]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

// POST /api/orders/:orderId/lines/:lineId/costing
async function createSheetController(req, res) {
  if (badUUID(req.params.lineId)) {
    return res.status(400).json({ success: false, message: 'Invalid line ID.' });
  }
  const { error, value } = createSheetSchema.validate(req.body, { abortEarly: false });
  if (error) return valErr(res, error.details);

  try {
    const sheet = await createCostingSheet(req.tenantId, req.params.lineId, req.user?.id, value);
    return res.status(201).json({ success: true, data: sheet });
  } catch (err) {
    console.error('[createSheet]', err.message);
    if (err.status === 404) return res.status(404).json({ success: false, message: err.message });
    if (err.code === '23505') {
      return res.status(409).json({ success: false, message: 'A costing sheet already exists for this version.' });
    }
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

// PUT /api/costing/:id
async function updateSheetController(req, res) {
  if (badUUID(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid costing sheet ID.' });
  }
  const { error, value } = updateSheetSchema.validate(req.body, { abortEarly: false });
  if (error) return valErr(res, error.details);

  try {
    const sheet = await updateCostingSheet(req.tenantId, req.params.id, value);
    if (!sheet) return res.status(404).json({ success: false, message: 'Costing sheet not found.' });
    return res.json({ success: true, data: sheet });
  } catch (err) {
    console.error('[updateSheet]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

// POST /api/costing/:id/lines
async function addLineController(req, res) {
  if (badUUID(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid costing sheet ID.' });
  }
  const { error, value } = costLineSchema.validate(req.body, { abortEarly: false });
  if (error) return valErr(res, error.details);

  try {
    const line = await addCostLine(req.tenantId, req.params.id, req.user?.id, value);
    return res.status(201).json({ success: true, data: line });
  } catch (err) {
    console.error('[addLine]', err.message);
    if (err.status === 404) return res.status(404).json({ success: false, message: err.message });
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

// PUT /api/costing/:id/lines/:lineId
async function updateLineController(req, res) {
  if (badUUID(req.params.id) || badUUID(req.params.lineId)) {
    return res.status(400).json({ success: false, message: 'Invalid ID.' });
  }
  const { error, value } = updateCostLineSchema.validate(req.body, { abortEarly: false });
  if (error) return valErr(res, error.details);

  try {
    const line = await updateCostLine(req.tenantId, req.params.id, req.params.lineId, value);
    if (!line) return res.status(404).json({ success: false, message: 'Cost line not found.' });
    return res.json({ success: true, data: line });
  } catch (err) {
    console.error('[updateLine]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

// DELETE /api/costing/:id/lines/:lineId
async function deleteLineController(req, res) {
  if (badUUID(req.params.id) || badUUID(req.params.lineId)) {
    return res.status(400).json({ success: false, message: 'Invalid ID.' });
  }
  try {
    const deleted = await deleteCostLine(req.tenantId, req.params.id, req.params.lineId);
    if (!deleted) return res.status(404).json({ success: false, message: 'Cost line not found.' });
    return res.json({ success: true, message: 'Cost line removed.' });
  } catch (err) {
    console.error('[deleteLine]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

// GET /api/costing/:id/summary
async function getSummaryController(req, res) {
  if (badUUID(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid costing sheet ID.' });
  }
  try {
    const summary = await getCostingSummary(req.tenantId, req.params.id);
    if (!summary) return res.status(404).json({ success: false, message: 'Costing sheet not found.' });
    return res.json({ success: true, data: summary });
  } catch (err) {
    console.error('[getSummary]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

module.exports = {
  getSheetController,
  createSheetController,
  updateSheetController,
  addLineController,
  updateLineController,
  deleteLineController,
  getSummaryController,
};