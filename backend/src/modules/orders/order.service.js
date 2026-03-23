// ============================================================
// FILE: src/modules/orders/order.service.js
// ============================================================

const pool = require('../../db/pool');   // FIX: was ../../db

// ─── Status Machine ───────────────────────────────────────────────────────────

const VALID_TRANSITIONS = {
  draft:         ['confirmed', 'cancelled'],
  confirmed:     ['in_production', 'cancelled'],
  in_production: ['shipped', 'cancelled'],
  shipped:       ['closed'],
  closed:        [],
  cancelled:     [],
};

function canTransition(from, to, role) {
  if (to === 'cancelled' && role !== 'admin') return false;
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

// ─── Row mappers ──────────────────────────────────────────────────────────────

function mapOrder(row) {
  if (!row) return null;
  return {
    id:                 row.id,
    tenantId:           row.tenant_id,
    orderNo:            row.order_no,
    buyerId:            row.buyer_id,
    buyerName:          row.buyer_name   || undefined,
    buyerCode:          row.buyer_code   || undefined,
    poNumber:           row.po_number,
    orderDate:          row.order_date,
    shipDate:           row.ship_date,
    paymentTerms:       row.payment_terms,
    shipmentTerms:      row.shipment_terms,
    destinationCountry: row.destination_country,
    currency:           row.currency,
    status:             row.status,
    totalQuantity:      parseInt(row.total_quantity, 10) || 0,
    totalValue:         parseFloat(row.total_value)      || 0,
    notes:              row.notes,
    isDeleted:          row.is_deleted,
    createdAt:          row.created_at,
    updatedAt:          row.updated_at,
    createdBy:          row.created_by,
  };
}

function mapOrderLine(row) {
  if (!row) return null;
  return {
    id:            row.id,
    tenantId:      row.tenant_id,
    orderId:       row.order_id,
    styleId:       row.style_id,
    styleCode:     row.style_code    || undefined,
    styleName:     row.style_name    || undefined,
    colorId:       row.color_id,
    colorName:     row.color_name    || undefined,
    colorHex:      row.color_hex     || undefined,
    sizeSetId:     row.size_set_id,
    sizeSetName:   row.size_set_name || undefined,
    totalQuantity: parseInt(row.total_quantity, 10) || 0,
    unitPrice:     parseFloat(row.unit_price)       || 0,
    totalValue:    parseFloat(row.total_value)      || 0,
    status:        row.status,
    isDeleted:     row.is_deleted,
    createdAt:     row.created_at,
    createdBy:     row.created_by,
  };
}

function mapMatrixCell(row) {
  return {
    id:        row.id,
    sizeLabel: row.size_label,
    colorId:   row.color_id,
    quantity:  parseInt(row.quantity, 10) || 0,
  };
}

// ─── List Orders ──────────────────────────────────────────────────────────────

async function listOrders(tenantId, filters, page, limit) {
  const offset = (page - 1) * limit;
  const values = [tenantId];
  const where  = ['o.tenant_id = $1', 'o.is_deleted = FALSE'];

  if (filters.buyerId) {
    values.push(filters.buyerId);
    where.push(`o.buyer_id = $${values.length}`);
  }
  if (filters.status) {
    values.push(filters.status);
    where.push(`o.status = $${values.length}::order_status_enum`);
  }
  if (filters.dateFrom) {
    values.push(filters.dateFrom);
    where.push(`o.order_date >= $${values.length}`);
  }
  if (filters.dateTo) {
    values.push(filters.dateTo);
    where.push(`o.order_date <= $${values.length}`);
  }
  if (filters.search) {
    values.push(`%${filters.search}%`);
    const n = values.length;
    where.push(`(o.order_no ILIKE $${n} OR o.po_number ILIKE $${n})`);
  }

  const whereClause = `WHERE ${where.join(' AND ')}`;

  const client = await pool.pool.connect();
  try {
    const [countRes, dataRes] = await Promise.all([
      client.query(
        `SELECT COUNT(*) AS count FROM orders o ${whereClause}`,
        [...values]
      ),
      client.query(
        `SELECT
           o.*,
           b.company_name AS buyer_name,
           b.buyer_code
         FROM orders o
         LEFT JOIN buyers b ON b.id = o.buyer_id AND b.tenant_id = o.tenant_id
         ${whereClause}
         ORDER BY o.created_at DESC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, limit, offset]
      ),
    ]);

    const total      = parseInt(countRes.rows[0].count, 10) || 0;
    const orders     = dataRes.rows.map(mapOrder);
    const totalPages = Math.ceil(total / limit) || 1;

    return { orders, total, page, totalPages, limit };
  } finally {
    client.release();
  }
}

// ─── Get Order By ID ──────────────────────────────────────────────────────────

async function getOrderById(tenantId, orderId) {
  const client = await pool.pool.connect();
  try {
    // Order header + buyer name
    const orderRes = await client.query(
      `SELECT o.*, b.company_name AS buyer_name, b.buyer_code
       FROM orders o
       LEFT JOIN buyers b ON b.id = o.buyer_id AND b.tenant_id = o.tenant_id
       WHERE o.tenant_id = $1 AND o.id = $2 AND o.is_deleted = FALSE
       LIMIT 1`,
      [tenantId, orderId]
    );
    if (orderRes.rowCount === 0) return null;
    const order = mapOrder(orderRes.rows[0]);

    // Lines with style + color + size set info
    const linesRes = await client.query(
      `SELECT
         ol.*,
         sm.style_code, sm.style_name,
         c.color_name, c.color_code AS color_hex,
         ss.name AS size_set_name, ss.sizes AS size_labels
       FROM order_lines ol
       LEFT JOIN style_master sm ON sm.id = ol.style_id
       LEFT JOIN colorways    c  ON c.id  = ol.color_id
       LEFT JOIN size_sets    ss ON ss.id = ol.size_set_id
       WHERE ol.tenant_id = $1 AND ol.order_id = $2 AND ol.is_deleted = FALSE
       ORDER BY ol.created_at ASC`,
      [tenantId, orderId]
    );
    const lines = linesRes.rows.map(mapOrderLine);

    // Matrix cells for all lines in one query
    const lineIds = lines.map(l => l.id);
    let matrixByLine = {};
    if (lineIds.length > 0) {
      const matrixRes = await client.query(
        `SELECT m.*, c.color_name
         FROM order_size_color_matrix m
         LEFT JOIN colorways c ON c.id = m.color_id
         WHERE m.tenant_id = $1 AND m.order_line_id = ANY($2::uuid[])
         ORDER BY m.order_line_id, m.size_label`,
        [tenantId, lineIds]
      );
      matrixRes.rows.forEach(row => {
        if (!matrixByLine[row.order_line_id]) matrixByLine[row.order_line_id] = [];
        matrixByLine[row.order_line_id].push(mapMatrixCell(row));
      });
    }

    // Attach matrix cells to each line
    const linesWithMatrix = lines.map(line => ({
      ...line,
      matrix: matrixByLine[line.id] || [],
    }));

    // Status history
    const historyRes = await client.query(
      `SELECT h.*, u.full_name AS changed_by_name
       FROM order_status_history h
       LEFT JOIN users u ON u.id = h.changed_by
       WHERE h.tenant_id = $1 AND h.order_id = $2
       ORDER BY h.changed_at ASC`,
      [tenantId, orderId]
    );

    return {
      ...order,
      lines:         linesWithMatrix,
      statusHistory: historyRes.rows,
    };
  } finally {
    client.release();
  }
}

// ─── Create Order ─────────────────────────────────────────────────────────────

async function createOrder(tenantId, userId, data) {
  const client = await pool.pool.connect();
  try {
    await client.query('BEGIN');

    // Insert order header
    // FIX: removed last_changed_by — that column does not exist in the schema
    const orderRes = await client.query(
      `INSERT INTO orders (
         tenant_id, buyer_id, po_number, order_date, ship_date,
         payment_terms, shipment_terms, destination_country, currency,
         notes, status, is_deleted, created_by
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6::payment_terms_enum, $7::shipment_terms_enum, $8, $9,
         $10, 'draft'::order_status_enum, FALSE, $11
       )
       RETURNING *`,
      [
        tenantId,
        data.buyerId,
        data.poNumber           || null,
        data.orderDate          || new Date().toISOString().split('T')[0],
        data.shipDate,
        data.paymentTerms       || 'TT',
        data.shipmentTerms      || 'FOB',
        data.destinationCountry || null,
        data.currency           || 'USD',
        data.notes              || null,
        userId,
      ]
    );
    const order = orderRes.rows[0];

    // Insert each line + its matrix cells
    const lines = data.lines || [];
    for (const lineData of lines) {
      // Sum quantity from matrix cells
      const matrixCells  = lineData.matrix || [];
      const lineQtyTotal = matrixCells.reduce((s, c) => s + (c.quantity || 0), 0);

      const lineRes = await client.query(
        `INSERT INTO order_lines (
           tenant_id, order_id, style_id, color_id, size_set_id,
           total_quantity, unit_price, status, is_deleted, created_by
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7::numeric, 'pending'::order_line_status_enum, FALSE, $8
         )
         RETURNING *`,
        [
          tenantId,
          order.id,
          lineData.styleId,
          lineData.colorId,
          lineData.sizeSetId,
          lineQtyTotal,
          lineData.unitPrice || 0,
          userId,
        ]
      );
      const line = lineRes.rows[0];

      // Insert matrix cells (skip zero-quantity cells)
      for (const cell of matrixCells) {
        if (!cell.quantity || cell.quantity <= 0) continue;
        await client.query(
          `INSERT INTO order_size_color_matrix
             (tenant_id, order_line_id, size_label, color_id, quantity, created_by)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (order_line_id, size_label, color_id)
           DO UPDATE SET quantity = EXCLUDED.quantity`,
          [
            tenantId,
            line.id,
            cell.size,
            cell.colorId || lineData.colorId,
            cell.quantity,
            userId,
          ]
        );
      }
    }

    // Record initial status history entry
    await client.query(
      `INSERT INTO order_status_history
         (tenant_id, order_id, from_status, to_status, changed_by)
       VALUES ($1, $2, NULL, 'draft'::order_status_enum, $3)`,
      [tenantId, order.id, userId]
    );

    await client.query('COMMIT');

    // Return full order object
    return getOrderById(tenantId, order.id);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ─── Update Order Header ──────────────────────────────────────────────────────

async function updateOrder(tenantId, orderId, data) {
  // Only draft orders can have their header edited
  const fieldMap = {
    buyerId:            v => [`buyer_id = $N`,                            v],
    poNumber:           v => [`po_number = $N`,                           v || null],
    orderDate:          v => [`order_date = $N`,                          v],
    shipDate:           v => [`ship_date = $N`,                           v],
    paymentTerms:       v => [`payment_terms = $N::payment_terms_enum`,   v],
    shipmentTerms:      v => [`shipment_terms = $N::shipment_terms_enum`, v],
    destinationCountry: v => [`destination_country = $N`,                 v || null],
    currency:           v => [`currency = $N`,                            v],
    notes:              v => [`notes = $N`,                               v || null],
  };

  const sets   = [];
  const values = [tenantId, orderId];

  for (const [key, builder] of Object.entries(fieldMap)) {
    if (data[key] !== undefined) {
      const [expr, val] = builder(data[key]);
      values.push(val);
      sets.push(expr.replace('$N', `$${values.length}`));
    }
  }

  const client = await pool.pool.connect();
  try {
    // If nothing to update just return the existing order
    if (sets.length === 0) {
      const existing = await client.query(
        `SELECT * FROM orders
         WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE
         LIMIT 1`,
        [tenantId, orderId]
      );
      if (existing.rowCount === 0) return null;
      return mapOrder(existing.rows[0]);
    }

    const res = await client.query(
      `UPDATE orders
       SET ${sets.join(', ')}, updated_at = NOW()
       WHERE tenant_id = $1 AND id = $2
         AND is_deleted = FALSE AND status = 'draft'
       RETURNING *`,
      values
    );

    if (res.rowCount === 0) return null;
    return mapOrder(res.rows[0]);
  } finally {
    client.release();
  }
}

// ─── Change Order Status ──────────────────────────────────────────────────────

async function changeOrderStatus(tenantId, orderId, toStatus, userId, role, remarks) {
  const client = await pool.pool.connect();
  try {
    await client.query('BEGIN');

    // Get current order
    const orderRes = await client.query(
      `SELECT * FROM orders
       WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE
       LIMIT 1`,
      [tenantId, orderId]
    );
    if (orderRes.rowCount === 0) {
      throw Object.assign(new Error('Order not found.'), { status: 404 });
    }

    const order = orderRes.rows[0];

    // Validate transition
    if (!canTransition(order.status, toStatus, role)) {
      throw Object.assign(
        new Error(`Invalid status transition: ${order.status} → ${toStatus}.`),
        { status: 422 }
      );
    }

    // FIX: removed last_changed_by from UPDATE — column does not exist
    await client.query(
      `UPDATE orders
       SET status = $3::order_status_enum, updated_at = NOW()
       WHERE tenant_id = $1 AND id = $2`,
      [tenantId, orderId, toStatus]
    );

    // Write to status history
    await client.query(
      `INSERT INTO order_status_history
         (tenant_id, order_id, from_status, to_status, changed_by, remarks)
       VALUES ($1, $2, $3::order_status_enum, $4::order_status_enum, $5, $6)`,
      [tenantId, orderId, order.status, toStatus, userId, remarks || null]
    );

    await client.query('COMMIT');

    return getOrderById(tenantId, orderId);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ─── Soft Delete Order ────────────────────────────────────────────────────────

async function deleteOrder(tenantId, orderId) {
  const res = await pool.query(
    `UPDATE orders
     SET is_deleted = TRUE, updated_at = NOW()
     WHERE tenant_id = $1 AND id = $2
       AND is_deleted = FALSE AND status = 'draft'`,
    [tenantId, orderId]
  );
  return res.rowCount > 0;
}

module.exports = {
  listOrders,
  getOrderById,
  createOrder,
  updateOrder,
  changeOrderStatus,
  deleteOrder,
  canTransition,
};









// ============================================================
// FILE: src/modules/orders/order.service.js
// ============================================================

// const pool = require('../../db/pool');

// // ─── Status Machine ───────────────────────────────────────────────────────────

// const VALID_TRANSITIONS = {
//   draft:         ['confirmed', 'cancelled'],
//   confirmed:     ['in_production', 'cancelled'],
//   in_production: ['shipped', 'cancelled'],
//   shipped:       ['closed'],
//   closed:        [],
//   cancelled:     [],
// };

// function canTransition(from, to, role) {
//   const allowedInMap = VALID_TRANSITIONS[from]?.includes(to) ?? false;
//   if (!allowedInMap) return false;

//   // Additional business rule: Only admins can perform cancellations
//   if (to === 'cancelled' && role !== 'admin') return false;

//   return true;
// }

// // ─── Row mappers ──────────────────────────────────────────────────────────────

// function mapOrder(row) {
//   if (!row) return null;
//   return {
//     id:                 row.id,
//     tenantId:           row.tenant_id,
//     orderNo:            row.order_no,
//     buyerId:            row.buyer_id,
//     buyerName:          row.buyer_name   || undefined,
//     buyerCode:          row.buyer_code   || undefined,
//     poNumber:           row.po_number,
//     orderDate:          row.order_date,
//     shipDate:           row.ship_date,
//     paymentTerms:       row.payment_terms,
//     shipmentTerms:      row.shipment_terms,
//     destinationCountry: row.destination_country,
//     currency:           row.currency,
//     status:             row.status,
//     totalQuantity:      parseInt(row.total_quantity, 10) || 0,
//     totalValue:         parseFloat(row.total_value)      || 0,
//     notes:              row.notes,
//     isDeleted:          row.is_deleted,
//     createdAt:          row.created_at,
//     updatedAt:          row.updated_at,
//     createdBy:          row.created_by,
//   };
// }

// function mapOrderLine(row) {
//   if (!row) return null;
//   return {
//     id:            row.id,
//     tenantId:      row.tenant_id,
//     orderId:       row.order_id,
//     styleId:       row.style_id,
//     styleCode:     row.style_code    || undefined,
//     styleName:     row.style_name    || undefined,
//     colorId:       row.color_id,
//     colorName:     row.color_name    || undefined,
//     colorHex:      row.color_hex     || undefined,
//     sizeSetId:     row.size_set_id,
//     sizeSetName:   row.size_set_name || undefined,
//     totalQuantity: parseInt(row.total_quantity, 10) || 0,
//     unitPrice:     parseFloat(row.unit_price)       || 0,
//     totalValue:    parseFloat(row.total_value)      || 0,
//     status:        row.status,
//     isDeleted:     row.is_deleted,
//     createdAt:     row.created_at,
//     createdBy:     row.created_by,
//   };
// }

// function mapMatrixCell(row) {
//   return {
//     id:        row.id,
//     sizeLabel: row.size_label,
//     colorId:   row.color_id,
//     quantity:  parseInt(row.quantity, 10) || 0,
//   };
// }

// // ─── Internal Helpers ─────────────────────────────────────────────────────────

// /**
//  * Recalculates the total quantity and value for an order header based on its lines.
//  */
// async function syncOrderTotals(client, tenantId, orderId) {
//   await client.query(
//     `UPDATE orders
//      SET total_quantity = COALESCE((SELECT SUM(total_quantity) FROM order_lines WHERE order_id = $2 AND is_deleted = FALSE), 0),
//          total_value = COALESCE((SELECT SUM(total_value) FROM order_lines WHERE order_id = $2 AND is_deleted = FALSE), 0),
//          updated_at = NOW()
//      WHERE tenant_id = $1 AND id = $2`,
//     [tenantId, orderId]
//   );
// }

// // ─── List Orders ──────────────────────────────────────────────────────────────

// async function listOrders(tenantId, filters, page = 1, limit = 20) {
//   const safePage = Math.max(1, parseInt(page, 10) || 1);
//   const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
//   const offset = (safePage - 1) * safeLimit;

//   const values = [tenantId];
//   const where  = ['o.tenant_id = $1', 'o.is_deleted = FALSE'];

//   if (filters.buyerId) {
//     values.push(filters.buyerId);
//     where.push(`o.buyer_id = $${values.length}`);
//   }
//   if (filters.status) {
//     values.push(filters.status);
//     where.push(`o.status = $${values.length}::order_status_enum`);
//   }
//   if (filters.dateFrom) {
//     values.push(filters.dateFrom);
//     where.push(`o.order_date >= $${values.length}`);
//   }
//   if (filters.dateTo) {
//     values.push(filters.dateTo);
//     where.push(`o.order_date <= $${values.length}`);
//   }
//   if (filters.search) {
//     values.push(`%${filters.search}%`);
//     const n = values.length;
//     where.push(`(o.order_no ILIKE $${n} OR o.po_number ILIKE $${n})`);
//   }

//   const whereClause = `WHERE ${where.join(' AND ')}`;
//   const client = await pool.pool.connect();

//   try {
//     const [countRes, dataRes] = await Promise.all([
//       client.query(`SELECT COUNT(*) AS count FROM orders o ${whereClause}`, values),
//       client.query(
//         `SELECT o.*, b.company_name AS buyer_name, b.buyer_code
//          FROM orders o
//          LEFT JOIN buyers b ON b.id = o.buyer_id AND b.tenant_id = o.tenant_id
//          ${whereClause}
//          ORDER BY o.created_at DESC
//          LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
//         [...values, safeLimit, offset]
//       ),
//     ]);

//     const total = parseInt(countRes.rows[0].count, 10) || 0;
//     const orders = dataRes.rows.map(mapOrder);
//     const totalPages = Math.ceil(total / safeLimit) || 1;

//     return { orders, total, page: safePage, totalPages, limit: safeLimit };
//   } finally {
//     client.release();
//   }
// }

// // ─── Get Order By ID ──────────────────────────────────────────────────────────

// async function getOrderById(tenantId, orderId) {
//   const client = await pool.pool.connect();
//   try {
//     const orderRes = await client.query(
//       `SELECT o.*, b.company_name AS buyer_name, b.buyer_code
//        FROM orders o
//        LEFT JOIN buyers b ON b.id = o.buyer_id AND b.tenant_id = o.tenant_id
//        WHERE o.tenant_id = $1 AND o.id = $2 AND o.is_deleted = FALSE`,
//       [tenantId, orderId]
//     );
//     if (orderRes.rowCount === 0) return null;
//     const order = mapOrder(orderRes.rows[0]);

//     const linesRes = await client.query(
//       `SELECT ol.*, sm.style_code, sm.style_name, c.color_name, c.color_code AS color_hex,
//               ss.name AS size_set_name, ss.sizes AS size_labels
//        FROM order_lines ol
//        LEFT JOIN style_master sm ON sm.id = ol.style_id
//        LEFT JOIN colorways c ON c.id = ol.color_id
//        LEFT JOIN size_sets ss ON ss.id = ol.size_set_id
//        WHERE ol.tenant_id = $1 AND ol.order_id = $2 AND ol.is_deleted = FALSE
//        ORDER BY ol.created_at ASC`,
//       [tenantId, orderId]
//     );
//     const lines = linesRes.rows.map(mapOrderLine);

//     const lineIds = lines.map(l => l.id);
//     let matrixByLine = {};
//     if (lineIds.length > 0) {
//       const matrixRes = await client.query(
//         `SELECT m.* FROM order_size_color_matrix m
//          WHERE m.tenant_id = $1 AND m.order_line_id = ANY($2::uuid[])`,
//         [tenantId, lineIds]
//       );
//       matrixRes.rows.forEach(row => {
//         if (!matrixByLine[row.order_line_id]) matrixByLine[row.order_line_id] = [];
//         matrixByLine[row.order_line_id].push(mapMatrixCell(row));
//       });
//     }

//     const historyRes = await client.query(
//       `SELECT h.*, u.full_name AS changed_by_name
//        FROM order_status_history h
//        LEFT JOIN users u ON u.id = h.changed_by
//        WHERE h.tenant_id = $1 AND h.order_id = $2
//        ORDER BY h.changed_at ASC`,
//       [tenantId, orderId]
//     );

//     return {
//       ...order,
//       lines: lines.map(l => ({ ...l, matrix: matrixByLine[l.id] || [] })),
//       statusHistory: historyRes.rows,
//     };
//   } finally {
//     client.release();
//   }
// }

// // ─── Create Order ─────────────────────────────────────────────────────────────

// async function createOrder(tenantId, userId, data) {
//   const client = await pool.pool.connect();
//   try {
//     await client.query('BEGIN');

//     const orderRes = await client.query(
//       `INSERT INTO orders (
//          tenant_id, buyer_id, po_number, order_date, ship_date,
//          payment_terms, shipment_terms, destination_country, currency,
//          notes, status, created_by
//        ) VALUES ($1, $2, $3, $4, $5, $6::payment_terms_enum, $7::shipment_terms_enum, $8, $9, $10, 'draft', $11)
//        RETURNING id`,
//       [
//         tenantId, data.buyerId, data.poNumber || null,
//         data.orderDate || new Date().toISOString().split('T')[0],
//         data.shipDate, data.paymentTerms || 'TT', data.shipmentTerms || 'FOB',
//         data.destinationCountry || null, data.currency || 'USD', data.notes || null, userId
//       ]
//     );
//     const orderId = orderRes.rows[0].id;

//     const allMatrixRows = [];

//     for (const lineData of (data.lines || [])) {
//       const matrixCells = lineData.matrix || [];
//       const lineQty = matrixCells.reduce((sum, c) => sum + (parseInt(c.quantity, 10) || 0), 0);
//       const lineVal = lineQty * (parseFloat(lineData.unitPrice) || 0);

//       const lineRes = await client.query(
//         `INSERT INTO order_lines (
//            tenant_id, order_id, style_id, color_id, size_set_id,
//            total_quantity, unit_price, total_value, status, created_by
//          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9)
//          RETURNING id`,
//         [tenantId, orderId, lineData.styleId, lineData.colorId, lineData.sizeSetId, lineQty, lineData.unitPrice || 0, lineVal, userId]
//       );
      
//       const lineId = lineRes.rows[0].id;
//       matrixCells.forEach(cell => {
//         if (cell.quantity > 0) {
//           allMatrixRows.push([tenantId, lineId, cell.size, lineData.colorId, cell.quantity, userId]);
//         }
//       });
//     }

//     // Bulk Matrix Insert using UNNEST for performance
//     if (allMatrixRows.length > 0) {
//       await client.query(
//         `INSERT INTO order_size_color_matrix (tenant_id, order_line_id, size_label, color_id, quantity, created_by)
//          SELECT * FROM UNNEST($1::uuid[], $2::uuid[], $3::text[], $4::uuid[], $5::int[], $6::uuid[])`,
//         [
//           allMatrixRows.map(r => r[0]), allMatrixRows.map(r => r[1]),
//           allMatrixRows.map(r => r[2]), allMatrixRows.map(r => r[3]),
//           allMatrixRows.map(r => r[4]), allMatrixRows.map(r => r[5])
//         ]
//       );
//     }

//     await syncOrderTotals(client, tenantId, orderId);
//     await client.query(
//       `INSERT INTO order_status_history (tenant_id, order_id, from_status, to_status, changed_by)
//        VALUES ($1, $2, NULL, 'draft', $3)`,
//       [tenantId, orderId, userId]
//     );

//     await client.query('COMMIT');
//     return getOrderById(tenantId, orderId);
//   } catch (err) {
//     await client.query('ROLLBACK');
//     throw err;
//   } finally {
//     client.release();
//   }
// }

// // ─── Update Order Header ──────────────────────────────────────────────────────

// async function updateOrder(tenantId, orderId, data) {
//   const sets = [];
//   const values = [tenantId, orderId];
//   const allowedFields = {
//     buyerId: 'buyer_id', poNumber: 'po_number', orderDate: 'order_date',
//     shipDate: 'ship_date', paymentTerms: 'payment_terms', shipmentTerms: 'shipment_terms',
//     destinationCountry: 'destination_country', currency: 'currency', notes: 'notes'
//   };

//   Object.entries(allowedFields).forEach(([key, col]) => {
//     if (data[key] !== undefined) {
//       values.push(data[key]);
//       let placeholder = `$${values.length}`;
//       if (key === 'paymentTerms') placeholder += '::payment_terms_enum';
//       if (key === 'shipmentTerms') placeholder += '::shipment_terms_enum';
//       sets.push(`${col} = ${placeholder}`);
//     }
//   });

//   if (sets.length === 0) return getOrderById(tenantId, orderId);

//   const client = await pool.pool.connect();
//   try {
//     const res = await client.query(
//       `UPDATE orders SET ${sets.join(', ')}, updated_at = NOW()
//        WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE AND status = 'draft'
//        RETURNING *`,
//       values
//     );
//     return res.rowCount > 0 ? mapOrder(res.rows[0]) : null;
//   } finally {
//     client.release();
//   }
// }

// // ─── Change Order Status ──────────────────────────────────────────────────────

// async function changeOrderStatus(tenantId, orderId, toStatus, userId, role, remarks) {
//   const client = await pool.pool.connect();
//   try {
//     await client.query('BEGIN');

//     const orderRes = await client.query(
//       `SELECT status FROM orders WHERE tenant_id = $1 AND id = $2 AND is_deleted = FALSE FOR UPDATE`,
//       [tenantId, orderId]
//     );
//     if (orderRes.rowCount === 0) throw Object.assign(new Error('Order not found'), { status: 404 });

//     const currentStatus = orderRes.rows[0].status;
//     if (!canTransition(currentStatus, toStatus, role)) {
//       throw Object.assign(new Error(`Invalid transition: ${currentStatus} -> ${toStatus}`), { status: 422 });
//     }

//     await client.query(
//       `UPDATE orders SET status = $3::order_status_enum, updated_at = NOW() WHERE tenant_id = $1 AND id = $2`,
//       [tenantId, orderId, toStatus]
//     );

//     await client.query(
//       `INSERT INTO order_status_history (tenant_id, order_id, from_status, to_status, changed_by, remarks)
//        VALUES ($1, $2, $3, $4, $5, $6)`,
//       [tenantId, orderId, currentStatus, toStatus, userId, remarks || null]
//     );

//     await client.query('COMMIT');
//     return getOrderById(tenantId, orderId);
//   } catch (err) {
//     await client.query('ROLLBACK');
//     throw err;
//   } finally {
//     client.release();
//   }
// }

// // ─── Soft Delete Order ────────────────────────────────────────────────────────

// async function deleteOrder(tenantId, orderId) {
//   const client = await pool.pool.connect();
//   try {
//     await client.query('BEGIN');
    
//     // Cascading soft delete
//     const res = await client.query(
//       `UPDATE orders SET is_deleted = TRUE, updated_at = NOW()
//        WHERE tenant_id = $1 AND id = $2 AND status = 'draft' AND is_deleted = FALSE`,
//       [tenantId, orderId]
//     );

//     if (res.rowCount > 0) {
//       await client.query(`UPDATE order_lines SET is_deleted = TRUE WHERE order_id = $1`, [orderId]);
//       // Matrix doesn't usually have is_deleted, but we filter by line_id anyway.
//     }

//     await client.query('COMMIT');
//     return res.rowCount > 0;
//   } catch (err) {
//     await client.query('ROLLBACK');
//     throw err;
//   } finally {
//     client.release();
//   }
// }

// module.exports = {
//   listOrders,
//   getOrderById,
//   createOrder,
//   updateOrder,
//   changeOrderStatus,
//   deleteOrder,
//   canTransition,
// };