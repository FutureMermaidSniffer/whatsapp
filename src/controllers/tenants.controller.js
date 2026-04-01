/**
 * Admin tenants controller — handles HTTP for tenant management.
 */
const { parsePagination, paginate } = require('../utils/pagination');

function tenantsController(tenantsService) {
  return {
    async list(req, res, next) {
      try {
        const { page, limit } = parsePagination(req.query);
        const { status, search } = req.query;
        const result = await tenantsService.list({ page, limit, status, search });
        res.json(paginate(result));
      } catch (err) {
        next(err);
      }
    },

    async getById(req, res, next) {
      try {
        const tenant = await tenantsService.getById(req.params.id);
        res.json({ data: tenant });
      } catch (err) {
        next(err);
      }
    },

    async create(req, res, next) {
      try {
        const result = await tenantsService.create({
          ...req.body,
          adminUserId: req.user.id,
        });
        res.status(201).json({ data: result });
      } catch (err) {
        next(err);
      }
    },

    async update(req, res, next) {
      try {
        const tenant = await tenantsService.update(req.params.id, req.body);
        res.json({ data: tenant });
      } catch (err) {
        next(err);
      }
    },

    async delete(req, res, next) {
      try {
        await tenantsService.delete(req.params.id);
        res.json({ message: 'Tenant deleted successfully' });
      } catch (err) {
        next(err);
      }
    },

    async changeStatus(req, res, next) {
      try {
        const tenant = await tenantsService.changeStatus(req.params.id, req.body.status);
        res.json({ data: tenant });
      } catch (err) {
        next(err);
      }
    },

    async impersonate(req, res, next) {
      try {
        const result = await tenantsService.impersonate(
          req.params.id,
          req.user.id,
          req.ip
        );
        res.json({ data: result });
      } catch (err) {
        next(err);
      }
    },
  };
}

module.exports = tenantsController;
