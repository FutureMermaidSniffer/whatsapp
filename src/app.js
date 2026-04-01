const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const errorHandler = require('./middleware/errorHandler');
const notFound = require('./middleware/notFound');
const healthRoutes = require('./routes/health.routes');
const createAuthRoutes = require('./routes/auth.routes');
const createAdminRoutes = require('./routes/admin.routes');
const createTenantRoutes = require('./routes/tenant.routes');
const whatsappCtrl = require('./controllers/whatsapp.controller');

function createApp(db = null) {
  const app = express();

  // Store db instance for use in routes
  if (db) {
    app.locals.db = db;
  }

  // Security & parsing middleware
  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Request logging (skip in test)
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('combined'));
  }

  // Routes
  app.use(healthRoutes);

  // Public webhook routes (no auth — verified by signature)
  if (db) {
    app.get('/webhooks/whatsapp', whatsappCtrl.verifyWebhook);
    app.post('/webhooks/whatsapp', (req, _res, next) => { req.db = db; next(); }, whatsappCtrl.receiveWebhook);
  }

  // Auth routes (require db)
  if (db) {
    app.use(createAuthRoutes(db));
    app.use(createAdminRoutes(db));
    app.use(createTenantRoutes(db));
  }

  // 404 handler (must come after all routes)
  app.use(notFound);

  // Centralized error handler (must be last)
  app.use(errorHandler);

  return app;
}

module.exports = createApp;
