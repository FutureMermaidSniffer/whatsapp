const { Router } = require('express');
const { authenticate } = require('../middleware/authenticate');
const validate = require('../middleware/validate');
const {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} = require('../validation/auth.validation');
const authControllerFactory = require('../controllers/auth.controller');
const authServiceFactory = require('../services/auth.service');
const usersDataFactory = require('../data/users.data');
const refreshTokensDataFactory = require('../data/refreshTokens.data');
const tenantsDataFactory = require('../data/tenants.data');

function createAuthRoutes(db) {
  const router = Router();

  // Wire up dependencies
  const usersData = usersDataFactory(db);
  const refreshTokensData = refreshTokensDataFactory(db);
  const tenantsData = tenantsDataFactory(db);
  const authSvc = authServiceFactory({ usersData, refreshTokensData, tenantsData });
  const controller = authControllerFactory(authSvc);

  router.post('/auth/register', validate(registerSchema), controller.register);
  router.post('/auth/login', validate(loginSchema), controller.login);
  router.post('/auth/refresh', validate(refreshTokenSchema), controller.refreshToken);
  router.post('/auth/logout', authenticate, controller.logout);
  router.post('/auth/forgot-password', validate(forgotPasswordSchema), controller.forgotPassword);
  router.post('/auth/reset-password', validate(resetPasswordSchema), controller.resetPassword);
  router.get('/auth/me', authenticate, controller.getMe);

  return router;
}

module.exports = createAuthRoutes;
