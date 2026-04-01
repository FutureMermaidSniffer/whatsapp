const { Router } = require('express');

const router = Router();

router.get('/health', async (req, res) => {
  const healthcheck = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development',
  };

  // DB check will be added in Step 2
  if (req.app.locals.db) {
    try {
      await req.app.locals.db.raw('SELECT 1');
      healthcheck.database = 'connected';
    } catch {
      healthcheck.database = 'disconnected';
      healthcheck.status = 'degraded';
    }
  }

  const statusCode = healthcheck.status === 'ok' ? 200 : 503;
  res.status(statusCode).json(healthcheck);
});

module.exports = router;
