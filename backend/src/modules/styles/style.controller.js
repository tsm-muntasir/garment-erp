// ============================================================
// FILE: src/modules/styles/style.controller.js  (CORRECTED)
// ============================================================

const Joi = require('joi');
const {
  getStyles,
  getStyleById,
  createStyle,
  updateStyle,
  softDeleteStyle,
  getBOM,
  addBOMLine,
  updateBOMLine,
  deleteBOMLine,
} = require('./style.service');

// ── Joi Schemas ───────────────────────────────────────────────

const listStylesSchema = Joi.object({
  page:     Joi.number().integer().min(1).default(1),
  limit:    Joi.number().integer().min(1).max(100).default(20),
  buyerId:  Joi.string().uuid().optional(),
  season:   Joi.string().max(50).optional(),
  category: Joi.string().valid('woven', 'knit').optional(),
  status:   Joi.string().valid('active', 'development', 'discontinued').optional(),
  search:   Joi.string().max(100).optional(),
});

const createStyleSchema = Joi.object({
  styleName:   Joi.string().min(1).max(255).required(),
  buyerId:     Joi.string().uuid().required(),
  season:      Joi.string().max(50).allow(null, '').optional(),
  year:        Joi.number().integer().min(2000).max(2100).optional(),
  category:    Joi.string().valid('woven', 'knit').required(),
  gender:      Joi.string().valid('men', 'women', 'kids', 'unisex').required(),
  description: Joi.string().allow('', null).optional(),
  status:      Joi.string().valid('active', 'development', 'discontinued').optional(),
});

// FIX 17: updateStyleSchema previously extended bomLineSchema.min(1) — that
// was wrong (it was a copy of updateBomLineSchema at the bottom). The correct
// approach is to strip all .required() calls and add .min(1) to the object.
// Using .fork() is the idiomatic Joi way to make all keys optional.
const updateStyleSchema = createStyleSchema
  .fork(Object.keys(createStyleSchema.describe().keys), (schema) => schema.optional())
  .min(1);

const bomLineSchema = Joi.object({
  itemType: Joi.string()
    .valid('fabric','lining','interlining','button','zipper','label','thread','other')
    .required(),
  itemCode:          Joi.string().max(255).required(),
  itemDescription:   Joi.string().max(1000).required(),
  uom:               Joi.string().valid('meter','kg','pcs','yard','dozen').required(),
  quantityPerPiece:  Joi.number().greater(0).precision(5).required(),
  wastagePercent:    Joi.number().min(0).max(100).precision(2).optional().default(0),
  supplierId:        Joi.string().uuid().allow(null).optional(),
});

// FIX 18: updateBomLineSchema must make all fields optional AND validate
// the object has min(1) field. bomLineSchema.min(1) as written only adds
// min(1) to the OBJECT key count, not makes fields optional — it still
// requires itemType, itemCode, etc. Use .fork() here too.
const updateBomLineSchema = bomLineSchema
  .fork(Object.keys(bomLineSchema.describe().keys), (schema) => schema.optional())
  .min(1);

// ── Shared validation helper ──────────────────────────────────

function validate(schema, data, isQuery = false) {
  return schema.validate(data, {
    abortEarly:  false,
    convert:     true,
    // FIX 19: stripUnknown on query params prevents unknown params silently
    // passing through to the service layer (e.g. ?__proto__=polluted).
    stripUnknown: isQuery,
  });
}

// ── Controllers ───────────────────────────────────────────────

async function listStyles(req, res) {
  const { error, value } = validate(listStylesSchema, req.query, true);
  if (error) {
    return res.status(400).json({
      success: false,
      message: 'Invalid query parameters.',
      details: error.details.map((d) => d.message),
    });
  }

  const { page, limit, buyerId, season, category, status, search } = value;

  try {
    const result = await getStyles(
      req.tenantId,
      { buyerId, season, category, status, search },
      page,
      limit,
    );
    return res.json({ success: true, data: result });
  } catch (err) {
    console.error('[listStyles]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

async function getStyle(req, res) {
  // FIX 20: Validate :id is a UUID before hitting the DB.
  // Without this check, a non-UUID like "../../etc/passwd" reaches the service.
  const { error: idErr } = Joi.string().uuid().validate(req.params.id);
  if (idErr) {
    return res.status(400).json({ success: false, message: 'Invalid style ID.' });
  }

  try {
    const style = await getStyleById(req.tenantId, req.params.id);
    if (!style) {
      return res.status(404).json({ success: false, message: 'Style not found.' });
    }
    return res.json({ success: true, data: style });
  } catch (err) {
    console.error('[getStyle]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

async function createStyleController(req, res) {
  const { error, value } = validate(createStyleSchema, req.body);
  if (error) {
    return res.status(400).json({
      success: false,
      message: 'Invalid request body.',
      details: error.details.map((d) => d.message),
    });
  }

  try {
    const created = await createStyle(req.tenantId, req.user?.id, value);
    return res.status(201).json({ success: true, data: created });
  } catch (err) {
    console.error('[createStyle]', err.message);
    // FIX 21: Distinguish FK violation (invalid buyerId) from generic 500
    if (err.code === '23503') {
      return res.status(400).json({
        success: false,
        message: 'Invalid buyerId: buyer does not exist.',
      });
    }
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

async function updateStyleController(req, res) {
  // FIX 20: UUID validation on route params
  const { error: idErr } = Joi.string().uuid().validate(req.params.id);
  if (idErr) {
    return res.status(400).json({ success: false, message: 'Invalid style ID.' });
  }

  const { error, value } = validate(updateStyleSchema, req.body);
  if (error) {
    return res.status(400).json({
      success: false,
      message: 'Invalid request body.',
      details: error.details.map((d) => d.message),
    });
  }

  try {
    const updated = await updateStyle(req.tenantId, req.params.id, value);
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Style not found.' });
    }
    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[updateStyle]', err.message);
    if (err.code === '23503') {
      return res.status(400).json({
        success: false,
        message: 'Invalid buyerId: buyer does not exist.',
      });
    }
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

async function deleteStyleController(req, res) {
  const { error: idErr } = Joi.string().uuid().validate(req.params.id);
  if (idErr) {
    return res.status(400).json({ success: false, message: 'Invalid style ID.' });
  }

  try {
    const found = await softDeleteStyle(req.tenantId, req.params.id);
    if (!found) {
      return res.status(404).json({ success: false, message: 'Style not found.' });
    }
    return res.json({ success: true, message: 'Style deleted successfully.' });
  } catch (err) {
    console.error('[deleteStyle]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

async function getBOMController(req, res) {
  const { error: idErr } = Joi.string().uuid().validate(req.params.id);
  if (idErr) {
    return res.status(400).json({ success: false, message: 'Invalid style ID.' });
  }

  try {
    const bom = await getBOM(req.tenantId, req.params.id);
    if (!bom) {
      // FIX 22: Return empty BOM instead of 404 when no BOM exists yet.
      // A style can legitimately have no BOM during early development phase.
      // Returning 404 breaks frontend rendering of a new style's detail page.
      return res.json({
        success: true,
        data: { lines: [], version: null, isActive: false },
      });
    }
    return res.json({ success: true, data: bom });
  } catch (err) {
    console.error('[getBOM]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

async function addBOMLineController(req, res) {
  const { error: idErr } = Joi.string().uuid().validate(req.params.id);
  if (idErr) {
    return res.status(400).json({ success: false, message: 'Invalid style ID.' });
  }

  const { error, value } = validate(bomLineSchema, req.body);
  if (error) {
    return res.status(400).json({
      success: false,
      message: 'Invalid request body.',
      details: error.details.map((d) => d.message),
    });
  }

  try {
    const line = await addBOMLine(req.tenantId, req.params.id, req.user?.id, value);
    if (!line) {
      return res.status(404).json({ success: false, message: 'Style not found.' });
    }
    return res.status(201).json({ success: true, data: line });
  } catch (err) {
    console.error('[addBOMLine]', err.message);
    // FIX 21: FK violation means invalid supplierId
    if (err.code === '23503') {
      return res.status(400).json({
        success: false,
        message: 'Invalid supplierId: supplier does not exist.',
      });
    }
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

async function updateBOMLineController(req, res) {
  // FIX 20: Validate both :id and :lineId
  const idSchema = Joi.string().uuid();
  if (idSchema.validate(req.params.id).error || idSchema.validate(req.params.lineId).error) {
    return res.status(400).json({ success: false, message: 'Invalid style or line ID.' });
  }

  const { error, value } = validate(updateBomLineSchema, req.body);
  if (error) {
    return res.status(400).json({
      success: false,
      message: 'Invalid request body.',
      details: error.details.map((d) => d.message),
    });
  }

  try {
    const updated = await updateBOMLine(req.tenantId, req.params.id, req.params.lineId, value);
    if (!updated) {
      return res.status(404).json({ success: false, message: 'BOM line not found.' });
    }
    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('[updateBOMLine]', err.message);
    if (err.code === '23503') {
      return res.status(400).json({
        success: false,
        message: 'Invalid supplierId: supplier does not exist.',
      });
    }
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

async function deleteBOMLineController(req, res) {
  const idSchema = Joi.string().uuid();
  if (idSchema.validate(req.params.id).error || idSchema.validate(req.params.lineId).error) {
    return res.status(400).json({ success: false, message: 'Invalid style or line ID.' });
  }

  try {
    const removed = await deleteBOMLine(req.tenantId, req.params.id, req.params.lineId);
    if (!removed) {
      return res.status(404).json({ success: false, message: 'BOM line not found.' });
    }
    return res.json({ success: true, message: 'BOM line removed successfully.' });
  } catch (err) {
    console.error('[deleteBOMLine]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
}

module.exports = {
  listStyles,
  getStyle,
  createStyleController,
  updateStyleController,
  deleteStyleController,
  getBOMController,
  addBOMLineController,
  updateBOMLineController,
  deleteBOMLineController,
};