// ============================================================
// FILE: src/modules/costing/costing.service.js
// ============================================================

const db = require('../../db/pool'); // FIX: was require('../../db')

// ─── Margin calculation (always server-side) ──────────────────────────────────

function calcSummary(sheet) {
  const totalCost =
    parseFloat(sheet.fabric_cost   || 0) +
    parseFloat(sheet.trim_cost     || 0) +
    parseFloat(sheet.cm_cost       || 0) +
    parseFloat(sheet.overhead_cost || 0) +
    parseFloat(sheet.freight_cost  || 0);

  const targetFob      = parseFloat(sheet.target_fob || 0);
  const actualFob      = parseFloat(sheet.actual_fob || 0) || targetFob;
  const profitPerPiece = targetFob - totalCost;
  const marginPercent  = targetFob > 0
    ? ((profitPerPiece / targetFob) * 100)
    : null;

  return {
    totalCost:      Math.round(totalCost      * 10000) / 10000,
    targetFob:      Math.round(targetFob      * 10000) / 10000,
    actualFob:      Math.round(actualFob      * 10000) / 10000,
    profitPerPiece: Math.round(profitPerPiece * 10000) / 10000,
    marginPercent:  marginPercent !== null
      ? Math.round(marginPercent * 100) / 100
      : null,
  };
}

// ─── Row mappers ──────────────────────────────────────────────────────────────

function mapSheet(row) {
  if (!row) return null;
  const summary = calcSummary(row);
  return {
    id:            row.id,
    tenantId:      row.tenant_id,
    orderLineId:   row.order_line_id,
    version:       row.version,
    status:        row.status,
    fabricCost:    parseFloat(row.fabric_cost)   || 0,
    trimCost:      parseFloat(row.trim_cost)     || 0,
    cmCost:        parseFloat(row.cm_cost)       || 0,
    overheadCost:  parseFloat(row.overhead_cost) || 0,
    freightCost:   parseFloat(row.freight_cost)  || 0,
    targetFob:     parseFloat(row.target_fob)    || 0,
    actualFob:     parseFloat(row.actual_fob)    || null,
    marginPercent: parseFloat(row.margin_percent)|| null,
    approvedBy:    row.approved_by,
    approvedAt:    row.approved_at,
    isDeleted:     row.is_deleted,
    createdAt:     row.created_at,
    updatedAt:     row.updated_at,
    createdBy:     row.created_by,
    summary,
  };
}

function mapLine(row) {
  if (!row) return null;
  return {
    id:          row.id,
    tenantId:    row.tenant_id,
    sheetId:     row.costing_sheet_id,
    section:     row.section,
    description: row.description,
    unitCost:    parseFloat(row.unit_cost) || 0,
    quantity:    parseFloat(row.quantity)  || 0,
    totalCost:   Math.round((parseFloat(row.total_cost || 0)) * 10000) / 10000,
    sortOrder:   row.sort_order,
    createdAt:   row.created_at,
    updatedAt:   row.updated_at,
    createdBy:   row.created_by,
  };
}

// ─── Get costing sheet by order line ─────────────────────────────────────────

async function getCostingSheet(tenantId, orderLineId) {
  // FIX: use db.pool.connect() instead of pool.connect()
  const client = await db.pool.connect();
  try {
    const sheetRes = await client.query(
      `SELECT cs.*, u.full_name AS approved_by_name
       FROM costing_sheets cs
       LEFT JOIN users u ON u.id = cs.approved_by
       WHERE cs.tenant_id     = $1
         AND cs.order_line_id = $2
         AND cs.is_deleted    = FALSE
       ORDER BY cs.version DESC
       LIMIT 1`,
      [tenantId, orderLineId]
    );

    if (sheetRes.rowCount === 0) return null;
    const sheet = mapSheet(sheetRes.rows[0]);

    const linesRes = await client.query(
      `SELECT * FROM costing_sheet_lines
       WHERE costing_sheet_id = $1
       ORDER BY section, sort_order, created_at`,
      [sheet.id]
    );

    const lines = linesRes.rows.map(mapLine);
    return { ...sheet, lines };
  } finally {
    client.release();
  }
}

// ─── Get costing sheet by ID ──────────────────────────────────────────────────

async function getCostingSheetById(tenantId, sheetId) {
  const client = await db.pool.connect();
  try {
    const sheetRes = await client.query(
      `SELECT * FROM costing_sheets
       WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE
       LIMIT 1`,
      [tenantId, sheetId]
    );
    if (sheetRes.rowCount === 0) return null;
    const sheet = mapSheet(sheetRes.rows[0]);

    const linesRes = await client.query(
      `SELECT * FROM costing_sheet_lines
       WHERE costing_sheet_id = $1
       ORDER BY section, sort_order, created_at`,
      [sheet.id]
    );

    const lines = linesRes.rows.map(mapLine);
    return { ...sheet, lines };
  } finally {
    client.release();
  }
}

// ─── Create costing sheet ─────────────────────────────────────────────────────

async function createCostingSheet(tenantId, orderLineId, userId, data) {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    // Verify order line exists
    const lineCheck = await client.query(
      `SELECT ol.id, o.currency FROM order_lines ol
       JOIN orders o ON o.id = ol.order_id
       WHERE ol.tenant_id = $1 AND ol.id = $2 AND ol.is_deleted = FALSE
       LIMIT 1`,
      [tenantId, orderLineId]
    );
    if (lineCheck.rowCount === 0) {
      throw Object.assign(new Error('Order line not found.'), { status: 404 });
    }

    // Get next version number for this order line
    const versionRes = await client.query(
      `SELECT COALESCE(MAX(version), 0) + 1 AS next_version
       FROM costing_sheets
       WHERE tenant_id = $1 AND order_line_id = $2`,
      [tenantId, orderLineId]
    );
    const version = versionRes.rows[0].next_version;

    const sheetRes = await client.query(
      `INSERT INTO costing_sheets (
         tenant_id, order_line_id, version, status,
         fabric_cost, trim_cost, cm_cost, overhead_cost, freight_cost,
         target_fob, actual_fob, is_deleted, created_by
       ) VALUES (
         $1, $2, $3, 'draft'::costing_status_enum,
         $4, $5, $6, $7, $8,
         $9, $10, FALSE, $11
       )
       RETURNING *`,
      [
        tenantId, orderLineId, version,
        data.fabricCost   || 0,
        data.trimCost     || 0,
        data.cmCost       || 0,
        data.overheadCost || 0,
        data.freightCost  || 0,
        data.targetFob    || 0,
        data.actualFob    || null,
        userId,
      ]
    );

    const sheet = mapSheet(sheetRes.rows[0]);

    // Insert cost lines if provided
    if (data.lines && data.lines.length > 0) {
      for (const [i, line] of data.lines.entries()) {
        await client.query(
          `INSERT INTO costing_sheet_lines
             (tenant_id, costing_sheet_id, section, description,
              unit_cost, quantity, sort_order, created_by)
           VALUES ($1, $2, $3::costing_section_enum, $4, $5, $6, $7, $8)`,
          [
            tenantId, sheet.id, line.section, line.description,
            line.unitCost || 0, line.quantity || 1,
            line.sortOrder ?? i, userId,
          ]
        );
      }
    }

    await client.query('COMMIT');
    return getCostingSheetById(tenantId, sheet.id);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ─── Update costing header ────────────────────────────────────────────────────

async function updateCostingSheet(tenantId, sheetId, data) {
  const fieldMap = {
    fabricCost:   v => ['fabric_cost   = $N', v],
    trimCost:     v => ['trim_cost     = $N', v],
    cmCost:       v => ['cm_cost       = $N', v],
    overheadCost: v => ['overhead_cost = $N', v],
    freightCost:  v => ['freight_cost  = $N', v],
    targetFob:    v => ['target_fob    = $N', v],
    actualFob:    v => ['actual_fob    = $N', v || null],
    status:       v => ['status = $N::costing_status_enum', v],
  };

  const sets   = [];
  const values = [tenantId, sheetId];

  for (const [key, builder] of Object.entries(fieldMap)) {
    if (data[key] !== undefined) {
      const [expr, val] = builder(data[key]);
      values.push(val);
      sets.push(expr.replace('$N', `$${values.length}`));
    }
  }

  if (sets.length === 0) return getCostingSheetById(tenantId, sheetId);

  const res = await db.query(
    `UPDATE costing_sheets
     SET ${sets.join(', ')}, updated_at = NOW()
     WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE
     RETURNING *`,
    values
  );

  if (res.rowCount === 0) return null;
  return getCostingSheetById(tenantId, sheetId);
}

// ─── Add cost line ────────────────────────────────────────────────────────────

async function addCostLine(tenantId, sheetId, userId, data) {
  const client = await db.pool.connect();
  try {
    // Verify sheet exists and belongs to tenant
    const check = await client.query(
      `SELECT id FROM costing_sheets
       WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE LIMIT 1`,
      [tenantId, sheetId]
    );
    if (check.rowCount === 0) {
      throw Object.assign(new Error('Costing sheet not found.'), { status: 404 });
    }

    // Get next sort order for this section
    const sortRes = await client.query(
      `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_sort
       FROM costing_sheet_lines
       WHERE costing_sheet_id = $1 AND section = $2::costing_section_enum`,
      [sheetId, data.section]
    );
    const sortOrder = data.sortOrder ?? sortRes.rows[0].next_sort;

    const res = await client.query(
      `INSERT INTO costing_sheet_lines
         (tenant_id, costing_sheet_id, section, description,
          unit_cost, quantity, sort_order, created_by)
       VALUES ($1, $2, $3::costing_section_enum, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        tenantId, sheetId, data.section, data.description,
        data.unitCost || 0, data.quantity || 1, sortOrder, userId,
      ]
    );

    // Recalculate header cost totals from all lines
    await recalcSheetTotals(client, tenantId, sheetId);

    return mapLine(res.rows[0]);
  } finally {
    client.release();
  }
}

// ─── Update cost line ─────────────────────────────────────────────────────────

async function updateCostLine(tenantId, sheetId, lineId, data) {
  const client = await db.pool.connect();
  try {
    const fieldMap = {
      description: v => ['description = $N', v],
      unitCost:    v => ['unit_cost    = $N', v],
      quantity:    v => ['quantity     = $N', v],
      sortOrder:   v => ['sort_order   = $N', v],
    };

    const sets   = [];
    const values = [tenantId, lineId, sheetId];

    for (const [key, builder] of Object.entries(fieldMap)) {
      if (data[key] !== undefined) {
        const [expr, val] = builder(data[key]);
        values.push(val);
        sets.push(expr.replace('$N', `$${values.length}`));
      }
    }

    if (sets.length === 0) {
      const existing = await client.query(
        `SELECT csl.* FROM costing_sheet_lines csl
         JOIN costing_sheets cs ON cs.id = csl.costing_sheet_id
         WHERE cs.tenant_id = $1 AND csl.id = $2 AND csl.costing_sheet_id = $3`,
        [tenantId, lineId, sheetId]
      );
      if (existing.rowCount === 0) return null;
      return mapLine(existing.rows[0]);
    }

    const res = await client.query(
      `UPDATE costing_sheet_lines csl
       SET ${sets.join(', ')}, updated_at = NOW()
       FROM costing_sheets cs
       WHERE cs.tenant_id          = $1
         AND csl.id                = $2
         AND csl.costing_sheet_id  = $3
         AND cs.id                 = csl.costing_sheet_id
         AND cs.is_deleted         = FALSE
       RETURNING csl.*`,
      values
    );

    if (res.rowCount === 0) return null;
    await recalcSheetTotals(client, tenantId, sheetId);
    return mapLine(res.rows[0]);
  } finally {
    client.release();
  }
}

// ─── Delete cost line ─────────────────────────────────────────────────────────

async function deleteCostLine(tenantId, sheetId, lineId) {
  const client = await db.pool.connect();
  try {
    const res = await client.query(
      `DELETE FROM costing_sheet_lines csl
       USING costing_sheets cs
       WHERE cs.tenant_id         = $1
         AND csl.id               = $2
         AND csl.costing_sheet_id = $3
         AND cs.id                = csl.costing_sheet_id
         AND cs.is_deleted        = FALSE`,
      [tenantId, lineId, sheetId]
    );

    if (res.rowCount === 0) return false;
    await recalcSheetTotals(client, tenantId, sheetId);
    return true;
  } finally {
    client.release();
  }
}

// ─── Recalculate header cost totals from lines ────────────────────────────────
// FIX: each section correctly maps to its own cost column only

async function recalcSheetTotals(client, tenantId, sheetId) {
  await client.query(
    `UPDATE costing_sheets
     SET
       fabric_cost   = COALESCE((
         SELECT SUM(total_cost) FROM costing_sheet_lines
         WHERE costing_sheet_id = $2 AND section = 'fabric'
       ), 0),
       trim_cost     = COALESCE((
         SELECT SUM(total_cost) FROM costing_sheet_lines
         WHERE costing_sheet_id = $2 AND section = 'trim'
       ), 0),
       cm_cost       = COALESCE((
         SELECT SUM(total_cost) FROM costing_sheet_lines
         WHERE costing_sheet_id = $2 AND section = 'cm'
       ), 0),
       overhead_cost = COALESCE((
         SELECT SUM(total_cost) FROM costing_sheet_lines
         WHERE costing_sheet_id = $2 AND section = 'overhead'
       ), 0),
       freight_cost  = COALESCE((
         SELECT SUM(total_cost) FROM costing_sheet_lines
         WHERE costing_sheet_id = $2 AND section = 'other'
       ), 0),
       updated_at    = NOW()
     WHERE tenant_id = $1 AND id = $2`,
    [tenantId, sheetId]
  );
}

// ─── Get summary ──────────────────────────────────────────────────────────────

async function getCostingSummary(tenantId, sheetId) {
  const res = await db.query(
    `SELECT * FROM costing_sheets
     WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE LIMIT 1`,
    [tenantId, sheetId]
  );
  if (res.rowCount === 0) return null;
  return calcSummary(res.rows[0]);
}

module.exports = {
  getCostingSheet,
  getCostingSheetById,
  createCostingSheet,
  updateCostingSheet,
  addCostLine,
  updateCostLine,
  deleteCostLine,
  getCostingSummary,
  calcSummary,
};