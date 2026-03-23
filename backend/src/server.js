// src/server.js
// Entry point — starts the HTTP server

require('dotenv').config();
const app  = require('./app');

const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
  console.log('');
  console.log('🚀 Garment ERP Backend running');
  console.log(`   Local:   http://localhost:${PORT}`);
  console.log(`   Health:  http://localhost:${PORT}/api/health`);
  console.log(`   Mode:    ${process.env.NODE_ENV || 'development'}`);
  console.log('');
});