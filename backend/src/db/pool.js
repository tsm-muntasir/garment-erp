// src/db/pool.js
// Shared PostgreSQL connection pool — imported by every module's service file

const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20,              // max connections in pool
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// Test connection on startup
pool.connect((err, client, release) => {
  if (err) {
    console.error('❌ Database connection failed:', err.message);
    return;
  }
  release();
  console.log('✅ Database connected successfully');
});

// Helper: run a parameterized query
// Usage: await db.query('SELECT * FROM users WHERE id = $1', [userId])
const query = (text, params) => pool.query(text, params);

module.exports = { query, pool };