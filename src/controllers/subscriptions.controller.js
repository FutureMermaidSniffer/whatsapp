function subscriptionsController(subscriptionsService, db) {
  return {
    async list(req, res, next) {
      try {
        const result = await subscriptionsService.list({
          page: parseInt(req.query.page) || 1,
          limit: parseInt(req.query.limit) || 20,
          status: req.query.status,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    },

    async getByTenantId(req, res, next) {
      try {
        const result = await subscriptionsService.getByTenantId(req.params.tenantId);
        res.json({ data: result });
      } catch (err) {
        next(err);
      }
    },

    async assign(req, res, next) {
      try {
        const subscription = await subscriptionsService.assign({
          tenantId: req.params.tenantId,
          planId: req.body.planId,
          status: req.body.status,
          startsAt: req.body.startsAt,
          endsAt: req.body.endsAt,
          trialEndsAt: req.body.trialEndsAt,
          assignedBy: req.user.id,
          notes: req.body.notes,
        });
        res.status(201).json({ data: subscription });
      } catch (err) {
        next(err);
      }
    },

    async update(req, res, next) {
      try {
        const subscription = await subscriptionsService.update(req.params.tenantId, req.body);
        res.json({ data: subscription });
      } catch (err) {
        next(err);
      }
    },

    async cancel(req, res, next) {
      try {
        const result = await subscriptionsService.cancel(req.params.tenantId);
        res.json(result);
      } catch (err) {
        next(err);
      }
    },

    // Tenant-facing: view own subscription
    async getOwn(req, res, next) {
      try {
        const tenantId = req.tenant?.id || req.user?.tenantId;
        const result = await subscriptionsService.getOwnSubscription(tenantId, db);
        res.json({ data: result });
      } catch (err) {
        next(err);
      }
    },
  };
}

module.exports = subscriptionsController;
