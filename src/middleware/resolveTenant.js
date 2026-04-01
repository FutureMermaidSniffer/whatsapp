const { NotFoundError, ForbiddenError } = require('../utils/AppError');
const tenantsDataFactory = require('../data/tenants.data');

/**
 * Middleware factory that resolves a tenant from the :tenantSlug URL param.
 * Attaches the full tenant object to req.tenant.
 *
 * Usage in routes:
 *   router.use('/api/v1/:tenantSlug', resolveTenant(db), tenantRoutes);
 */
function resolveTenant(db) {
  const tenantsData = tenantsDataFactory(db);

  return async (req, res, next) => {
    try {
      const { tenantSlug } = req.params;
      if (!tenantSlug) {
        return next(new NotFoundError('Tenant'));
      }

      const tenant = await tenantsData.findBySlug(tenantSlug);
      if (!tenant) {
        return next(new NotFoundError('Tenant'));
      }

      if (tenant.status === 'suspended') {
        return next(new ForbiddenError('Tenant account is suspended'));
      }

      if (tenant.status === 'inactive') {
        return next(new ForbiddenError('Tenant account is inactive'));
      }

      // Verify that the authenticated user belongs to this tenant
      // (unless they are a super_admin, who can access any tenant)
      if (req.user && req.user.role !== 'super_admin') {
        if (req.user.tenantId !== tenant.id) {
          return next(new ForbiddenError('Access denied to this tenant'));
        }
      }

      req.tenant = tenant;
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = resolveTenant;
