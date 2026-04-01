const { ForbiddenError } = require('../utils/AppError');
const usersDataFactory = require('../data/users.data');

/**
 * Middleware factory that checks if the authenticated user has a specific permission.
 * Super admins bypass all permission checks.
 *
 * Usage:
 *   router.post('/contacts', authenticate, requirePermission(db, 'contacts.create'), handler);
 */
function requirePermission(db, permissionKey) {
  const usersData = usersDataFactory(db);

  return async (req, res, next) => {
    try {
      // Super admin bypasses all permission checks
      if (req.user && req.user.role === 'super_admin') {
        return next();
      }

      // Tenant admin has all permissions by default
      if (req.user && req.user.role === 'tenant_admin') {
        return next();
      }

      // Staff: check role-based permissions
      if (!req.user) {
        return next(new ForbiddenError('Insufficient permissions'));
      }

      const permissions = await usersData.getPermissions(req.user.id);
      if (!permissions.includes(permissionKey)) {
        return next(new ForbiddenError('Insufficient permissions'));
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = requirePermission;
