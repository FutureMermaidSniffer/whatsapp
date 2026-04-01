const { Router } = require('express');
const { authenticate, requireSuperAdmin } = require('../middleware/authenticate');
const validate = require('../middleware/validate');
const {
  createPlanSchema,
  updatePlanSchema,
  assignSubscriptionSchema,
  updateSubscriptionSchema,
} = require('../validation/plans.validation');
const {
  createTenantSchema,
  updateTenantSchema,
  changeStatusSchema,
  tenantIdParamSchema,
} = require('../validation/tenants.validation');
const plansControllerFactory = require('../controllers/plans.controller');
const subscriptionsControllerFactory = require('../controllers/subscriptions.controller');
const tenantsControllerFactory = require('../controllers/tenants.controller');
const plansServiceFactory = require('../services/plans.service');
const subscriptionsServiceFactory = require('../services/subscriptions.service');
const tenantsServiceFactory = require('../services/tenants.service');
const plansDataFactory = require('../data/plans.data');
const subscriptionsDataFactory = require('../data/subscriptions.data');
const tenantsDataFactory = require('../data/tenants.data');
const usersDataFactory = require('../data/users.data');
const auditLogsDataFactory = require('../data/auditLogs.data');

function createAdminRoutes(db) {
  const router = Router();

  // Wire up dependencies
  const plansData = plansDataFactory(db);
  const subscriptionsData = subscriptionsDataFactory(db);
  const tenantsData = tenantsDataFactory(db);
  const usersData = usersDataFactory(db);
  const auditLogsData = auditLogsDataFactory(db);
  const plansSvc = plansServiceFactory({ plansData });
  const subscriptionsSvc = subscriptionsServiceFactory({ subscriptionsData, plansData, tenantsData });
  const tenantsSvc = tenantsServiceFactory({ tenantsData, usersData, subscriptionsData, auditLogsData });
  const plansCtrl = plansControllerFactory(plansSvc);
  const subsCtrl = subscriptionsControllerFactory(subscriptionsSvc, db);
  const tenantsCtrl = tenantsControllerFactory(tenantsSvc);

  // All admin routes require auth + super_admin
  router.use('/admin', authenticate, requireSuperAdmin);

  // Tenants
  router.get('/admin/tenants', tenantsCtrl.list);
  router.post('/admin/tenants', validate(createTenantSchema), tenantsCtrl.create);
  router.get('/admin/tenants/:id', validate(tenantIdParamSchema), tenantsCtrl.getById);
  router.put('/admin/tenants/:id', validate(updateTenantSchema), tenantsCtrl.update);
  router.delete('/admin/tenants/:id', validate(tenantIdParamSchema), tenantsCtrl.delete);
  router.patch('/admin/tenants/:id/status', validate(changeStatusSchema), tenantsCtrl.changeStatus);
  router.post('/admin/tenants/:id/impersonate', validate(tenantIdParamSchema), tenantsCtrl.impersonate);

  // Plans
  router.get('/admin/plans', plansCtrl.list);
  router.post('/admin/plans', validate(createPlanSchema), plansCtrl.create);
  router.get('/admin/plans/:id', validate({ params: updatePlanSchema.params }), plansCtrl.getById);
  router.put('/admin/plans/:id', validate(updatePlanSchema), plansCtrl.update);
  router.delete('/admin/plans/:id', validate({ params: updatePlanSchema.params }), plansCtrl.delete);

  // Subscriptions
  router.get('/admin/subscriptions', subsCtrl.list);
  router.post('/admin/tenants/:tenantId/subscription', validate(assignSubscriptionSchema), subsCtrl.assign);
  router.get('/admin/tenants/:tenantId/subscription', subsCtrl.getByTenantId);
  router.put('/admin/tenants/:tenantId/subscription', validate(updateSubscriptionSchema), subsCtrl.update);
  router.delete('/admin/tenants/:tenantId/subscription', subsCtrl.cancel);

  return router;
}

module.exports = createAdminRoutes;
