// ============================================================
// FILE: src/modules/samples/sample.controller.js
// ============================================================

const Joi = require('joi');
const {
  listSamplesForOrder,
  initSampleMilestones,
  updateSample,
  getOverdueSamples,
} = require('./sample.service');

// ─── GET /api/orders/:orderId/samples ────────────────────────────────────────
async function listSamplesController(req, res) {
  try {
    const { orderId } = req.params;
    const tenantId    = req.tenantId;

    const data = await listSamplesForOrder(orderId, tenantId);
    return res.json({ success: true, data });
  } catch (err) {
    console.error('[samples:list]', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
}

// ─── POST /api/orders/:orderId/samples ───────────────────────────────────────
const initSchema = Joi.object({
  lineId:   Joi.string().uuid().required(),
  dueDates: Joi.object({
    proto: Joi.string().isoDate().allow(null, ''),
    fit:   Joi.string().isoDate().allow(null, ''),
    pp:    Joi.string().isoDate().allow(null, ''),
    top:   Joi.string().isoDate().allow(null, ''),
  }).optional(),
});

async function initSamplesController(req, res) {
  try {
    const { orderId } = req.params;
    const tenantId    = req.tenantId;
    const userId      = req.userId;

    const { error, value } = initSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error.details[0].message });
    }

    const milestones = await initSampleMilestones(
      orderId,
      value.lineId,
      tenantId,
      userId,
      value.dueDates ?? {}
    );

    return res.status(201).json({ success: true, data: milestones });
  } catch (err) {
    console.error('[samples:init]', err.message);
    const status = err.message.includes('already initialized') ? 409 : 500;
    return res.status(status).json({ success: false, message: err.message });
  }
}

// ─── PUT /api/samples/:id ────────────────────────────────────────────────────
const updateSchema = Joi.object({
  dueDate:        Joi.string().isoDate().allow(null, '').optional(),
  submissionDate: Joi.string().isoDate().allow(null, '').optional(),
  status:         Joi.string()
    .valid('pending', 'submitted', 'approved', 'rejected', 'approved_with_comments')
    .optional(),
  buyerComments:  Joi.string().max(1000).allow(null, '').optional(),
}).min(1); // at least one field required

async function updateSampleController(req, res) {
  try {
    const { id }   = req.params;
    const tenantId = req.tenantId;
    const userId   = req.userId;

    const { error, value } = updateSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error.details[0].message });
    }

    const updated = await updateSample(id, tenantId, userId, value);
    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[samples:update]', err.message);
    const status = err.message.includes('Cannot transition') ? 422 : 500;
    return res.status(status).json({ success: false, message: err.message });
  }
}

// ─── GET /api/samples/overdue ─────────────────────────────────────────────────
async function overdueController(req, res) {
  try {
    const tenantId = req.tenantId;
    const data     = await getOverdueSamples(tenantId);
    return res.json({ success: true, data, count: data.length });
  } catch (err) {
    console.error('[samples:overdue]', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = {
  listSamplesController,
  initSamplesController,
  updateSampleController,
  overdueController,
};