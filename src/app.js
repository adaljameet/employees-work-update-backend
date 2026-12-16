const express = require('express');
const cors = require('cors');
const path = require('path');
const apiRoutes = require('./routes/api');
const { getDatabaseMode } = require('./utils/dbStore');

const app = express();

// Security and middleware
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ limit: '25mb', extended: true }));

// Static uploads serving
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'Employee Management System API v1',
    database: getDatabaseMode(),
    mongoUriConfigured: Boolean(process.env.MONGODB_URI)
  });
});

// Mount Master API v1 router with optional debug audit logger
app.use('/api/v1', (req, res, next) => {
  if (req.query.fromDate || req.query.toDate || req.query.dateFrom || req.query.dateTo) {
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      const count = body?.count !== undefined ? body.count : (Array.isArray(body?.data) ? body.data.length : 'N/A');
      console.log(`[API DateFilter] ${req.method} ${req.originalUrl} | fromDate: ${req.query.fromDate || req.query.dateFrom || 'none'}, toDate: ${req.query.toDate || req.query.dateTo || 'none'} => ${count} records returned`);
      return originalJson(body);
    };
  }
  next();
}, apiRoutes);

// Serve Frontend in Production / All-In-One Unified Mode
const frontendDist = path.join(__dirname, '../../frontend/dist');
app.use(express.static(frontendDist));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
    return next();
  }
  res.sendFile(path.join(frontendDist, 'index.html'));
});

// Centralized error handler
app.use((err, req, res, next) => {
  console.error('Unhandled Application Error:', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error'
  });
});

module.exports = app;
