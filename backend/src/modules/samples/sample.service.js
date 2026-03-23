// ============================================================
// FILE: src/modules/samples/sample.service.js
// ============================================================

const db = require('../../db/pool');

// Sample types in strict order
const SAMPLE_TYPES = ['proto', 'fit', 'pp', 'top'];

// Valid status transitions
const VALID_TRANSITIONS = {
  pending:                ['submitted'],
  submitted:              ['approved', 'rejected', 'approved_with_comments'],
  approved:               [],                    // terminal — no further changes
  approved_with_comments: [],                    // terminal
  rejected:               ['submitted'],         // resubmission allowed
};

// ─── List all samples for an order (grouped by order_line) ───────────────────
async function listSamplesForOrder(orderId, tenantId) {
  // Get order lines with style info
  const { rows: lines } = await db.query(
    `SELECT
       ol.id          AS line_id,
       sm.style_code,
       sm.style_name,
       c.color_name,
       ol.total_quantity,
       o.ship_date,
       o.currency
     FROM order_lines ol
     JOIN style_master sm ON sm.id = ol.style_id
     LEFT JOIN colorways c ON c.id = ol.color_id
     JOIN orders o ON o.id = ol.order_id
     WHERE ol.order_id  = $1
       AND ol.tenant_id = $2
       AND ol.is_deleted = FALSE
     ORDER BY ol.created_at ASC`,
    [orderId, tenantId]
  );

  if (lines.length === 0) return [];

  const lineIds = lines.map((l) => l.line_id);

  // Get all sample milestones for these lines
  const { rows: milestones } = await db.query(
    `SELECT
       id,
       order_line_id,
       sample_type,
       due_date,
       submission_date,
       approval_date,
       status,
       buyer_comments,
       revision_count,
       created_at,
       updated_at
     FROM sample_milestones
     WHERE order_line_id = ANY($1::uuid[])
       AND tenant_id     = $2
       AND is_deleted    = FALSE
     ORDER BY
       order_line_id,
       CASE sample_type
         WHEN 'proto' THEN 1
         WHEN 'fit'   THEN 2
         WHEN 'pp'    THEN 3
         WHEN 'top'   THEN 4
       END`,
    [lineIds, tenantId]
  );

  // Group milestones by order_line_id
  const milestoneMap = {};
  for (const m of milestones) {
    if (!milestoneMap[m.order_line_id]) milestoneMap[m.order_line_id] = [];
    milestoneMap[m.order_line_id].push(m);
  }

  return lines.map((line) => ({
    lineId:        line.line_id,
    styleCode:     line.style_code,
    styleName:     line.style_name,
    colorName:     line.color_name,
    totalQuantity: line.total_quantity,
    shipDate:      line.ship_date,
    currency:      line.currency,
    milestones:    milestoneMap[line.line_id] ?? [],
  }));
}

// ─── Initialize sample milestones for an order line ──────────────────────────
async function initSampleMilestones(orderId, lineId, tenantId, userId, dueDates) {
  // Verify line belongs to order
  const { rows: lineRows } = await db.query(
    `SELECT id FROM order_lines
     WHERE id = $1 AND order_id = $2 AND tenant_id = $3 AND is_deleted = FALSE`,
    [lineId, orderId, tenantId]
  );
  if (lineRows.length === 0) throw new Error('Order line not found');

  // Check if milestones already exist
  const { rows: existing } = await db.query(
    `SELECT id FROM sample_milestones
     WHERE order_line_id = $1 AND tenant_id = $2 AND is_deleted = FALSE`,
    [lineId, tenantId]
  );
  if (existing.length > 0) throw new Error('Sample milestones already initialized for this line');

  // dueDates: { proto: 'YYYY-MM-DD', fit: '...', pp: '...', top: '...' }
  const insertValues = SAMPLE_TYPES.map((type, i) => ({
    type,
    dueDate: dueDates?.[type] ?? null,
  }));

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const created = [];
    for (const { type, dueDate } of insertValues) {
      const { rows } = await client.query(
        `INSERT INTO sample_milestones
           (tenant_id, order_line_id, sample_type, due_date, status, revision_count, created_by)
         VALUES ($1, $2, $3, $4, 'pending', 0, $5)
         RETURNING *`,
        [tenantId, lineId, type, dueDate, userId]
      );
      created.push(rows[0]);
    }

    await client.query('COMMIT');
    return created;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ─── Update a sample milestone ────────────────────────────────────────────────
async function updateSample(sampleId, tenantId, userId, updates) {
  // Fetch current record
  const { rows } = await db.query(
    `SELECT * FROM sample_milestones
     WHERE id = $1 AND tenant_id = $2 AND is_deleted = FALSE`,
    [sampleId, tenantId]
  );
  if (rows.length === 0) throw new Error('Sample milestone not found');

  const current = rows[0];

  // Validate status transition if status is being changed
  if (updates.status && updates.status !== current.status) {
    const allowed = VALID_TRANSITIONS[current.status] ?? [];
    if (!allowed.includes(updates.status)) {
      throw new Error(
        `Cannot transition sample from '${current.status}' to '${updates.status}'. ` +
        `Allowed: ${allowed.join(', ') || 'none'}`
      );
    }
  }

  // Auto-set approval_date when status becomes approved/approved_with_comments
  let approvalDate = current.approval_date;
  if (
    updates.status &&
    ['approved', 'approved_with_comments'].includes(updates.status) &&
    !current.approval_date
  ) {
    approvalDate = new Date();
  }

  // Auto-increment revision_count on resubmission (rejected → submitted)
  let revisionCount = current.revision_count;
  if (
    current.status === 'rejected' &&
    updates.status === 'submitted'
  ) {
    revisionCount += 1;
  }

  const { rows: updated } = await db.query(
    `UPDATE sample_milestones SET
       due_date        = COALESCE($1, due_date),
       submission_date = COALESCE($2, submission_date),
       approval_date   = COALESCE($3, approval_date),
       status          = COALESCE($4, status),
       buyer_comments  = COALESCE($5, buyer_comments),
       revision_count  = $6,
       updated_at      = NOW()
     WHERE id = $7 AND tenant_id = $8
     RETURNING *`,
    [
      updates.dueDate        ?? null,
      updates.submissionDate ?? null,
      approvalDate,
      updates.status         ?? null,
      updates.buyerComments  ?? null,
      revisionCount,
      sampleId,
      tenantId,
    ]
  );

  return updated[0];
}

// ─── Get all overdue samples (for dashboard) ──────────────────────────────────
async function getOverdueSamples(tenantId) {
  const { rows } = await db.query(
    `SELECT
       sm.id,
       sm.sample_type,
       sm.due_date,
       sm.status,
       sm.revision_count,
       o.order_no,
       o.id          AS order_id,
       o.ship_date,
       b.company_name AS buyer_name,
       st.style_name,
       st.style_code,
       c.color_name,
       NOW()::date - sm.due_date::date AS days_overdue
     FROM sample_milestones sm
     JOIN order_lines ol ON ol.id = sm.order_line_id
     JOIN orders o       ON o.id  = ol.order_id
     JOIN buyers b       ON b.id  = o.buyer_id
     JOIN style_master st ON st.id = ol.style_id
     LEFT JOIN colorways c ON c.id = ol.color_id
     WHERE sm.tenant_id  = $1
       AND sm.is_deleted = FALSE
       AND sm.due_date   < NOW()::date
       AND sm.status NOT IN ('approved', 'approved_with_comments')
       AND o.status NOT IN ('shipped', 'closed', 'cancelled')
     ORDER BY sm.due_date ASC`,
    [tenantId]
  );
  return rows;
}

// ─── PP check: is PP approved for this order line? (used by order status change)
async function isPPApproved(lineId, tenantId) {
  const { rows } = await db.query(
    `SELECT status FROM sample_milestones
     WHERE order_line_id = $1
       AND tenant_id     = $2
       AND sample_type   = 'pp'
       AND is_deleted    = FALSE`,
    [lineId, tenantId]
  );
  if (rows.length === 0) return false;
  return ['approved', 'approved_with_comments'].includes(rows[0].status);
}

module.exports = {
  listSamplesForOrder,
  initSampleMilestones,
  updateSample,
  getOverdueSamples,
  isPPApproved,
};