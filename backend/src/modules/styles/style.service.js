// ============================================================
// FILE: src/modules/styles/style.service.js  (CORRECTED)
// ============================================================

/**
 * SAMPLE JSON: POST /api/styles
 * {
 *   "styleName": "Men's Slim Fit Shirt",
 *   "buyerId": "8d5f86b0-8d1e-4e6c-9b68-3b2e1dfc9f10",
 *   "season": "SS25",
 *   "year": 2025,
 *   "category": "woven",
 *   "gender": "men",
 *   "description": "Slim fit woven shirt for SS25 season.",
 *   "status": "development"
 * }
 *
 * SAMPLE JSON: POST /api/styles/:id/bom
 * {
 *   "itemType": "fabric",
 *   "itemCode": "FAB-001",
 *   "itemDescription": "100% cotton poplin, 120 GSM",
 *   "uom": "meter",
 *   "quantityPerPiece": 1.8,
 *   "wastagePercent": 5,
 *   "supplierId": "2b4a1b19-4b26-4c9c-a823-56c90a3d6e90"
 * }
 */

const { pool, query } = require('../../db/pool');

// ── Row mappers ───────────────────────────────────────────────

function mapStyleRow(row) {
  if (!row) return null;
  return {
    id:          row.id,
    tenantId:    row.tenant_id,
    styleCode:   row.style_code,
    styleName:   row.style_name,
    buyerId:     row.buyer_id,
    // FIX 23: Include buyer name in style rows when available (joined queries)
    buyerName:   row.buyer_name || undefined,
    season:      row.season,
    year:        row.year,
    category:    row.category,
    gender:      row.gender,
    description: row.description,
    status:      row.status,
    isDeleted:   row.is_deleted,
    createdAt:   row.created_at,
    updatedAt:   row.updated_at,
    createdBy:   row.created_by,
  };
}

function mapBomLineRow(row) {
  if (!row) return null;
  return {
    id:               row.id,
    tenantId:         row.tenant_id,
    bomHeaderId:      row.bom_header_id,
    itemType:         row.item_type,
    itemCode:         row.item_code,
    itemDescription:  row.item_description,
    uom:              row.uom,
    quantityPerPiece: parseFloat(row.quantity_per_piece),  // FIX 24: NUMERIC from pg comes as string
    wastagePercent:   parseFloat(row.wastage_percent),     // FIX 24: same
    // FIX 25: Pre-calculate grossQuantity here so every consumer gets it
    grossQuantity:    parseFloat(
      (parseFloat(row.quantity_per_piece) * (1 + parseFloat(row.wastage_percent) / 100)).toFixed(5)
    ),
    supplierId:  row.supplier_id,
    supplierName: row.supplier_name || undefined,  // FIX 23: when joined
    isDeleted:   row.is_deleted,
    createdAt:   row.created_at,
    updatedAt:   row.updated_at,
    createdBy:   row.created_by,
  };
}

// ── Service functions ─────────────────────────────────────────

async function getStyles(tenantId, filters, page, limit) {
  const offset = (page - 1) * limit;

  const values = [tenantId];
  const where  = ['sm.tenant_id = $1', 'sm.is_deleted = FALSE'];

  if (filters.buyerId) {
    values.push(filters.buyerId);
    where.push(`sm.buyer_id = $${values.length}`);
  }
  if (filters.season) {
    values.push(filters.season);
    where.push(`sm.season = $${values.length}`);
  }
  if (filters.category) {
    values.push(filters.category);
    where.push(`sm.category = $${values.length}::style_category_enum`);
  }
  if (filters.status) {
    values.push(filters.status);
    where.push(`sm.status = $${values.length}::style_status_enum`);
  }
  if (filters.search) {
    // FIX 26: Use pg_trgm GIN index correctly — ILIKE with % is supported by the index.
    // Push one value and reference it twice using the SAME $N placeholder.
    // The original code pushed TWO values for the same search term which is wasteful
    // and breaks the placeholder numbering if other filters come after search.
    values.push(`%${filters.search}%`);
    const n = values.length;
    where.push(`(sm.style_code ILIKE $${n} OR sm.style_name ILIKE $${n})`);
  }

  const whereClause = `WHERE ${where.join(' AND ')}`;

  // FIX 23: JOIN buyers to return buyer_name in list — avoids N+1 calls from frontend
  const countQuery = `
    SELECT COUNT(*) AS count
    FROM style_master sm
    ${whereClause}
  `;

  const dataQuery = `
    SELECT
      sm.id,
      sm.tenant_id,
      sm.style_code,
      sm.style_name,
      sm.buyer_id,
      b.company_name AS buyer_name,
      sm.season,
      sm.year,
      sm.category,
      sm.gender,
      sm.description,
      sm.status,
      sm.is_deleted,
      sm.created_at,
      sm.updated_at,
      sm.created_by
    FROM style_master sm
    LEFT JOIN buyers b ON b.id = sm.buyer_id AND b.tenant_id = sm.tenant_id
    ${whereClause}
    ORDER BY sm.created_at DESC
    LIMIT $${values.length + 1} OFFSET $${values.length + 2}
  `;

  const client = await pool.connect();
  try {
    // FIX 27: Run count and data queries in parallel — halves the round-trip time
    const [countResult, dataResult] = await Promise.all([
      client.query(countQuery, [...values]),
      client.query(dataQuery,  [...values, limit, offset]),
    ]);

    const total      = parseInt(countResult.rows[0].count, 10) || 0;
    const styles     = dataResult.rows.map(mapStyleRow);
    const totalPages = Math.ceil(total / limit) || 1;

    return { styles, total, page, totalPages, limit };
  } finally {
    client.release();
  }
}

async function getStyleById(tenantId, styleId) {
  const client = await pool.connect();
  try {
    // FIX 28: Run style + colorways queries in parallel (they don't depend on each other)
    const [styleRes, colorwaysRes] = await Promise.all([
      client.query(
        `SELECT
           sm.*,
           b.company_name AS buyer_name
         FROM style_master sm
         LEFT JOIN buyers b ON b.id = sm.buyer_id AND b.tenant_id = sm.tenant_id
         WHERE sm.tenant_id = $1 AND sm.id = $2 AND sm.is_deleted = FALSE
         LIMIT 1`,
        [tenantId, styleId],
      ),
      client.query(
        `SELECT id, tenant_id, style_id, color_name, color_code, pantone_code,
                status, is_deleted, created_at, updated_at, created_by
         FROM colorways
         WHERE tenant_id = $1 AND style_id = $2 AND is_deleted = FALSE
         ORDER BY created_at ASC`,
        [tenantId, styleId],
      ),
    ]);

    if (styleRes.rowCount === 0) return null;
    const style = mapStyleRow(styleRes.rows[0]);

    const colorways = colorwaysRes.rows.map((row) => ({
      id:          row.id,
      tenantId:    row.tenant_id,
      styleId:     row.style_id,
      colorName:   row.color_name,
      colorCode:   row.color_code,
      pantoneCode: row.pantone_code,
      status:      row.status,
      isDeleted:   row.is_deleted,
      createdAt:   row.created_at,
      updatedAt:   row.updated_at,
      createdBy:   row.created_by,
    }));

    // BOM header query (depends on styleId from above — sequential is fine)
    const bomHeaderRes = await client.query(
      `SELECT id, tenant_id, style_id, version, is_active, is_deleted,
              created_at, updated_at, created_by
       FROM bom_header
       WHERE tenant_id = $1 AND style_id = $2 AND is_deleted = FALSE AND is_active = TRUE
       LIMIT 1`,
      [tenantId, styleId],
    );

    let bom = null;

    if (bomHeaderRes.rowCount > 0) {
      const header = bomHeaderRes.rows[0];

      // FIX 23: JOIN supplier name into BOM lines — avoids N+1 from frontend
      const linesRes = await client.query(
        `SELECT
           bl.*,
           s.company_name AS supplier_name
         FROM bom_lines bl
         LEFT JOIN suppliers s ON s.id = bl.supplier_id AND s.tenant_id = bl.tenant_id
         WHERE bl.tenant_id = $1 AND bl.bom_header_id = $2 AND bl.is_deleted = FALSE
         ORDER BY bl.created_at ASC`,
        [tenantId, header.id],
      );

      bom = {
        id:        header.id,
        tenantId:  header.tenant_id,
        styleId:   header.style_id,
        version:   header.version,
        isActive:  header.is_active,
        isDeleted: header.is_deleted,
        createdAt: header.created_at,
        updatedAt: header.updated_at,
        createdBy: header.created_by,
        lines:     linesRes.rows.map(mapBomLineRow),
      };
    }

    return { ...style, colorways, bom };
  } finally {
    client.release();
  }
}

async function createStyle(tenantId, userId, data) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const year = data.year || new Date().getFullYear();

    // style_code auto-generated by DB trigger set_style_code()
    const insertRes = await client.query(
      `INSERT INTO style_master (
         tenant_id, style_name, buyer_id, season, year,
         category, gender, description, status, is_deleted, created_by
       )
       VALUES (
         $1, $2, $3, $4, $5,
         $6::style_category_enum, $7::gender_enum, $8,
         COALESCE($9::style_status_enum, 'development'::style_status_enum),
         FALSE, $10
       )
       RETURNING
         id, tenant_id, style_code, style_name, buyer_id, season, year,
         category, gender, description, status, is_deleted,
         created_at, updated_at, created_by`,
      [
        tenantId,
        data.styleName,
        data.buyerId,
        data.season  || null,
        year,
        data.category,
        data.gender,
        data.description || null,
        data.status      || null,
        userId           || null,
      ],
    );

    await client.query('COMMIT');
    return mapStyleRow(insertRes.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function updateStyle(tenantId, styleId, data) {
  // FIX 29: If no fields provided, return the existing record — don't
  // open a transaction or hit the DB unnecessarily.
  const fieldMap = {
    styleName:   (v) => ['style_name = $N',            v],
    buyerId:     (v) => ['buyer_id = $N',              v],
    season:      (v) => ['season = $N',                v || null],
    year:        (v) => ['year = $N',                  v],
    category:    (v) => ['category = $N::style_category_enum', v],
    gender:      (v) => ['gender = $N::gender_enum',   v],
    description: (v) => ['description = $N',           v || null],
    status:      (v) => ['status = $N::style_status_enum', v],
  };

  const sets   = [];
  const values = [tenantId, styleId];

  for (const [key, builder] of Object.entries(fieldMap)) {
    if (data[key] !== undefined) {
      const [expr, val] = builder(data[key]);
      values.push(val);
      sets.push(expr.replace('$N', `$${values.length}`));
    }
  }

  const client = await pool.connect();
  try {
    if (sets.length === 0) {
      // Nothing changed — return current record
      const existing = await client.query(
        `SELECT * FROM style_master
         WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE LIMIT 1`,
        [tenantId, styleId],
      );
      if (existing.rowCount === 0) return null;
      return mapStyleRow(existing.rows[0]);
    }

    const res = await client.query(
      `UPDATE style_master
       SET ${sets.join(', ')}, updated_at = NOW()
       WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE
       RETURNING
         id, tenant_id, style_code, style_name, buyer_id, season, year,
         category, gender, description, status, is_deleted,
         created_at, updated_at, created_by`,
      values,
    );

    if (res.rowCount === 0) return null;
    return mapStyleRow(res.rows[0]);
  } finally {
    client.release();
  }
}

async function softDeleteStyle(tenantId, styleId) {
  const res = await pool.query(
    `UPDATE style_master
     SET is_deleted = TRUE, updated_at = NOW()
     WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE`,
    [tenantId, styleId],
  );
  // FIX 30: No need to acquire a client for a single query — pool.query() is fine.
  return res.rowCount > 0;
}

async function getBOM(tenantId, styleId) {
  const client = await pool.connect();
  try {
    const headerRes = await client.query(
      `SELECT id, tenant_id, style_id, version, is_active, is_deleted,
              created_at, updated_at, created_by
       FROM bom_header
       WHERE tenant_id = $1 AND style_id = $2 AND is_deleted = FALSE AND is_active = TRUE
       LIMIT 1`,
      [tenantId, styleId],
    );

    if (headerRes.rowCount === 0) return null;
    const header = headerRes.rows[0];

    // FIX 23: JOIN supplier name
    const linesRes = await client.query(
      `SELECT bl.*, s.company_name AS supplier_name
       FROM bom_lines bl
       LEFT JOIN suppliers s ON s.id = bl.supplier_id AND s.tenant_id = bl.tenant_id
       WHERE bl.tenant_id = $1 AND bl.bom_header_id = $2 AND bl.is_deleted = FALSE
       ORDER BY bl.created_at ASC`,
      [tenantId, header.id],
    );

    return {
      id:        header.id,
      tenantId:  header.tenant_id,
      styleId:   header.style_id,
      version:   header.version,
      isActive:  header.is_active,
      isDeleted: header.is_deleted,
      createdAt: header.created_at,
      updatedAt: header.updated_at,
      createdBy: header.created_by,
      lines:     linesRes.rows.map(mapBomLineRow),
    };
  } finally {
    client.release();
  }
}

// Ensure active BOM header exists for a style; creates version 1 if not.
// Must be called within an existing transaction.
async function ensureActiveBOMHeader(client, tenantId, styleId, userId) {
  const styleRes = await client.query(
    `SELECT id FROM style_master
     WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE LIMIT 1`,
    [tenantId, styleId],
  );
  if (styleRes.rowCount === 0) return null;

  const headerRes = await client.query(
    `SELECT id, tenant_id, style_id, version, is_active, is_deleted,
            created_at, updated_at, created_by
     FROM bom_header
     WHERE tenant_id = $1 AND style_id = $2 AND is_deleted = FALSE AND is_active = TRUE
     LIMIT 1`,
    [tenantId, styleId],
  );

  if (headerRes.rowCount > 0) return headerRes.rows[0];

  // Create initial BOM header at version 1
  const insertRes = await client.query(
    `INSERT INTO bom_header (tenant_id, style_id, version, is_active, is_deleted, created_by)
     VALUES ($1, $2, 1, TRUE, FALSE, $3)
     RETURNING id, tenant_id, style_id, version, is_active, is_deleted,
               created_at, updated_at, created_by`,
    [tenantId, styleId, userId || null],
  );
  return insertRes.rows[0];
}

async function addBOMLine(tenantId, styleId, userId, data) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const header = await ensureActiveBOMHeader(client, tenantId, styleId, userId);
    if (!header) {
      await client.query('ROLLBACK');
      return null;
    }

    const insertRes = await client.query(
      `INSERT INTO bom_lines (
         tenant_id, bom_header_id, item_type, item_code, item_description,
         uom, quantity_per_piece, wastage_percent, supplier_id, is_deleted, created_by
       )
       VALUES (
         $1, $2, $3::bom_item_type_enum, $4, $5,
         $6::uom_enum, $7, COALESCE($8, 0), $9, FALSE, $10
       )
       RETURNING
         id, tenant_id, bom_header_id, item_type, item_code, item_description,
         uom, quantity_per_piece, wastage_percent, supplier_id, is_deleted,
         created_at, updated_at, created_by`,
      [
        tenantId,
        header.id,
        data.itemType,
        data.itemCode,
        data.itemDescription,
        data.uom,
        data.quantityPerPiece,
        data.wastagePercent,
        data.supplierId || null,
        userId          || null,
      ],
    );

    await client.query('COMMIT');
    return mapBomLineRow(insertRes.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function updateBOMLine(tenantId, styleId, bomLineId, data) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Verify line belongs to this tenant+style before updating
    const lineCheck = await client.query(
      `SELECT bl.id
       FROM bom_lines bl
       JOIN bom_header bh ON bh.id = bl.bom_header_id AND bh.tenant_id = bl.tenant_id
       WHERE bl.tenant_id = $1 AND bl.id = $2 AND bl.is_deleted = FALSE
         AND bh.style_id = $3 AND bh.is_deleted = FALSE
       LIMIT 1`,
      [tenantId, bomLineId, styleId],
    );

    if (lineCheck.rowCount === 0) {
      await client.query('ROLLBACK');
      return null;
    }

    const fieldMap = {
      itemType:         (v) => [`item_type = $N::bom_item_type_enum`, v],
      itemCode:         (v) => [`item_code = $N`,                     v],
      itemDescription:  (v) => [`item_description = $N`,              v],
      uom:              (v) => [`uom = $N::uom_enum`,                 v],
      quantityPerPiece: (v) => [`quantity_per_piece = $N`,            v],
      wastagePercent:   (v) => [`wastage_percent = $N`,               v],
      supplierId:       (v) => [`supplier_id = $N`,                   v || null],
    };

    const sets   = [];
    const values = [tenantId, bomLineId];

    for (const [key, builder] of Object.entries(fieldMap)) {
      if (data[key] !== undefined) {
        const [expr, val] = builder(data[key]);
        values.push(val);
        sets.push(expr.replace('$N', `$${values.length}`));
      }
    }

    // FIX 31: If no fields changed, return the existing line — not null.
    // The original returned null for a no-op update, causing a false 404.
    if (sets.length === 0) {
      await client.query('ROLLBACK');
      const existing = await pool.query(
        `SELECT * FROM bom_lines WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE LIMIT 1`,
        [tenantId, bomLineId],
      );
      return existing.rowCount > 0 ? mapBomLineRow(existing.rows[0]) : null;
    }

    const updateRes = await client.query(
      `UPDATE bom_lines
       SET ${sets.join(', ')}, updated_at = NOW()
       WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE
       RETURNING
         id, tenant_id, bom_header_id, item_type, item_code, item_description,
         uom, quantity_per_piece, wastage_percent, supplier_id, is_deleted,
         created_at, updated_at, created_by`,
      values,
    );

    await client.query('COMMIT');
    if (updateRes.rowCount === 0) return null;
    return mapBomLineRow(updateRes.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function deleteBOMLine(tenantId, styleId, bomLineId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const lineCheck = await client.query(
      `SELECT bl.id
       FROM bom_lines bl
       JOIN bom_header bh ON bh.id = bl.bom_header_id AND bh.tenant_id = bl.tenant_id
       WHERE bl.tenant_id = $1 AND bl.id = $2 AND bl.is_deleted = FALSE
         AND bh.style_id = $3 AND bh.is_deleted = FALSE
       LIMIT 1`,
      [tenantId, bomLineId, styleId],
    );

    if (lineCheck.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }

    const res = await client.query(
      `UPDATE bom_lines
       SET is_deleted = TRUE, updated_at = NOW()
       WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE`,
      [tenantId, bomLineId],
    );

    await client.query('COMMIT');
    return res.rowCount > 0;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  getStyles,
  getStyleById,
  createStyle,
  updateStyle,
  softDeleteStyle,
  getBOM,
  addBOMLine,
  updateBOMLine,
  deleteBOMLine,
};