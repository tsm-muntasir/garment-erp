// ============================================================
// FILE: src/app.js  (CORRECTED)
// ============================================================

const express      = require('express');
const helmet       = require('helmet');
const cors         = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit    = require('express-rate-limit');

// ── Import all route modules at the top (once each) ──────────
const authRoutes   = require('./auth/auth.routes');
const styleRoutes  = require('./modules/styles/style.routes');
const orderRoutes  = require('./modules/orders/order.routes');
const buyerRoutes  = require('./modules/buyers/buyer.routes');

const { orderRouter: costingOrderRouter, costingRouter } =
  require('./modules/costing/costing.routes');

const { orderRouter: sampleOrderRouter, sampleRouter } =
  require('./modules/samples/sample.routes');

const app = express();

// ── Security middleware ───────────────────────────────────────
app.use(helmet());

app.use(cors({
  origin:         process.env.ALLOWED_ORIGIN || 'http://localhost:3000',
  credentials:    true,
  methods:        ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(cookieParser());

// ── Rate limiting ─────────────────────────────────────────────
app.set('trust proxy', 1);

const limiter = rateLimit({
  windowMs:        15 * 60 * 1000,
  max:             100,
  standardHeaders: true,
  legacyHeaders:   false,
});
app.use(limiter);

// ── Body parsing ──────────────────────────────────────────────
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ── Health check ──────────────────────────────────────────────
app.get('/api/health', (_req, res) =>
  res.json({ success: true, message: 'Garment ERP API is running', timestamp: new Date() })
);

// ── Convenience redirects for browser access ───────────────────
// If users open backend URL directly, send them to frontend auth pages.
const FRONTEND_ORIGIN = process.env.ALLOWED_ORIGIN || 'http://localhost:3000';
app.get('/', (_req, res) => res.redirect(`${FRONTEND_ORIGIN}/login`));
app.get('/login', (_req, res) => res.redirect(`${FRONTEND_ORIGIN}/login`));
app.get('/register', (_req, res) => res.redirect(`${FRONTEND_ORIGIN}/register`));

// ── Routes ────────────────────────────────────────────────────
// NOTE: Nested routes (costing, samples) must be registered
// BEFORE the parent /api/orders route to avoid conflicts.

app.use('/api/auth',   authRoutes);
app.use('/api/buyers', buyerRoutes);
app.use('/api/styles', styleRoutes);

// Costing — nested under order lines (register before /api/orders)
app.use('/api/orders/:orderId/lines/:lineId/costing', costingOrderRouter);
app.use('/api/costing', costingRouter);

// Samples — nested under orders (register before /api/orders)
app.use('/api/orders/:orderId/samples', sampleOrderRouter);
app.use('/api/samples', sampleRouter);

// Orders — register AFTER nested routes
app.use('/api/orders', orderRoutes);

// ── Global error handler ──────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  console.error('[Unhandled error]', err);
  return res.status(500).json({
    success: false,
    message: 'Internal server error.',
  });
});

// ── 404 handler ───────────────────────────────────────────────
app.use((req, res) => {
  return res.status(404).json({
    success: false,
    message: `Cannot ${req.method} ${req.path}`,
  });
});

module.exports = app;