// const express = require('express');
// const { verifyToken } = require('../../auth/auth.middleware');
// const db = require('../../db/pool');

// const router = express.Router();

// // GET /api/buyers — list all active buyers for this tenant
// router.get('/', verifyToken, async (req, res) => {
//   try {
//     const { rows } = await db.query(
//       `SELECT id, buyer_code, company_name, contact_person,
//               email, country, currency, payment_terms
//        FROM buyers
//        WHERE tenant_id = $1
//          AND is_deleted = FALSE
//          AND is_active  = TRUE
//        ORDER BY company_name ASC`,
//       [req.tenantId]
//     );
//     return res.json({ success: true, data: rows });
//   } catch (err) {
//     console.error('[buyers]', err.message);
//     return res.status(500).json({ success: false, message: 'Internal server error.' });
//   }
// });

// module.exports = router;

const express = require('express');
const db = require('../../db/pool');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    // Temporarily return all buyers across all tenants for testing
    const { rows } = await db.query(
      `SELECT id, buyer_code, company_name, contact_person,
              email, country, currency, payment_terms
       FROM buyers
       WHERE is_deleted = FALSE
         AND is_active  = TRUE
       ORDER BY company_name ASC`
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[buyers]', err.message);
    return res.status(500).json({ success: false, message: 'Internal server error.' });
  }
});

module.exports = router;
