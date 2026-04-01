function plansController(plansService) {
  return {
    async list(req, res, next) {
      try {
        const plans = await plansService.list({ activeOnly: req.query.active === 'true' });
        res.json({ data: plans });
      } catch (err) {
        next(err);
      }
    },

    async getById(req, res, next) {
      try {
        const plan = await plansService.getById(req.params.id);
        res.json({ data: plan });
      } catch (err) {
        next(err);
      }
    },

    async create(req, res, next) {
      try {
        const plan = await plansService.create(req.body);
        res.status(201).json({ data: plan });
      } catch (err) {
        next(err);
      }
    },

    async update(req, res, next) {
      try {
        const plan = await plansService.update(req.params.id, req.body);
        res.json({ data: plan });
      } catch (err) {
        next(err);
      }
    },

    async delete(req, res, next) {
      try {
        const result = await plansService.delete(req.params.id);
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  };
}

module.exports = plansController;
