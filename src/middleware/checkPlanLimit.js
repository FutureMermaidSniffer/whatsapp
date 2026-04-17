const { PlanLimitError, ForbiddenError } = require('../utils/AppError');
const subscriptionsDataFactory = require('../data/subscriptions.data');

/**
 * Count functions for each feature key.
 * Each returns the current count for a given tenant.
 */
function getCountFunctions(db) {
  return {
    contacts: async (tenantId) => {
      const [{ count }] = await db('contacts').where({ tenant_id: tenantId }).count('* as count');
      return parseInt(count, 10);
    },
    campaigns: async (tenantId) => {
      const [{ count }] = await db('campaigns').where({ tenant_id: tenantId }).count('* as count');
      return parseInt(count, 10);
    },
    template_bots: async (tenantId) => {
      const [{ count }] = await db('template_bots').where({ tenant_id: tenantId }).count('* as count');
      return parseInt(count, 10);
    },
    message_bots: async (tenantId) => {
      const [{ count }] = await db('message_bots').where({ tenant_id: tenantId }).count('* as count');
      return parseInt(count, 10);
    },
    ai_prompts: async (tenantId) => {
      const [{ count }] = await db('ai_prompts').where({ tenant_id: tenantId }).count('* as count');
      return parseInt(count, 10);
    },
    canned_replies: async (tenantId) => {
      const [{ count }] = await db('canned_replies').where({ tenant_id: tenantId }).count('* as count');
      return parseInt(count, 10);
    },
    staff_members: async (tenantId) => {
      const [{ count }] = await db('users')
        .where({ tenant_id: tenantId, role: 'staff', status: 'active' })
        .count('* as count');
      return parseInt(count, 10);
    },
    whatsapp_numbers: async (tenantId) => {
      const [{ count }] = await db('whatsapp_accounts').where({ tenant_id: tenantId }).count('* as count');
      return parseInt(count, 10);
    },
    conversations: async (tenantId) => {
      const [{ count }] = await db('conversations').where({ tenant_id: tenantId }).count('* as count');
      return parseInt(count, 10);
    },
    bot_flows: async (tenantId) => {
      // Combines template_bots and message_bots
      const [tb] = await db('template_bots').where({ tenant_id: tenantId }).count('* as count');
      const [mb] = await db('message_bots').where({ tenant_id: tenantId }).count('* as count');
      return parseInt(tb.count, 10) + parseInt(mb.count, 10);
    },
  };
}

/**
 * Middleware factory that checks plan limits before allowing resource creation.
 * Super admins bypass all plan limit checks.
 *
 * Usage:
 *   router.post('/contacts', authenticate, checkPlanLimit(db, 'contacts'), handler);
 *
 * @param {import('knex').Knex} db
 * @param {string} featureKey - The feature key to check (e.g., 'contacts', 'campaigns')
 */
function checkPlanLimit(db, featureKey) {
  const subscriptionsData = subscriptionsDataFactory(db);
  const countFunctions = getCountFunctions(db);

  return async (req, res, next) => {
    try {
      // Super admin bypasses plan limits
      if (req.user && req.user.role === 'super_admin') {
        return next();
      }

      const tenantId = req.tenant?.id || req.user?.tenantId;
      if (!tenantId) {
        return next(new ForbiddenError('No tenant context'));
      }

      // Get tenant's active subscription
      const subscription = await subscriptionsData.findByTenantId(tenantId);
      if (!subscription) {
        return next(new ForbiddenError('No active subscription'));
      }

      const features = subscription.plan_features || {};
      const limit = features[featureKey];

      // No limit defined for this feature — allow by default
      if (limit === undefined || limit === null) {
        return next();
      }

      // -1 means unlimited
      if (limit === -1) {
        return next();
      }

      // 0 means disabled
      if (limit === 0) {
        return next(
          new PlanLimitError(featureKey, 0, 0)
        );
      }

      // Count current usage
      const countFn = countFunctions[featureKey];
      if (!countFn) {
        // No count function for this feature — allow
        return next();
      }

      let current;
      try {
        current = await countFn(tenantId);
      } catch {
        // Table might not exist yet — allow through
        return next();
      }

      if (current >= limit) {
        return next(new PlanLimitError(featureKey, current, limit));
      }

      // Attach usage info for convenience
      req.planUsage = { feature: featureKey, current, limit };
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Utility: check a plan limit programmatically (no middleware).
 */
async function checkLimit(db, tenantId, featureKey) {
  const subscriptionsData = subscriptionsDataFactory(db);
  const countFunctions = getCountFunctions(db);

  const subscription = await subscriptionsData.findByTenantId(tenantId);
  if (!subscription) {
    return { allowed: false, current: 0, limit: 0, reason: 'No active subscription' };
  }

  const features = subscription.plan_features || {};
  const limit = features[featureKey];

  if (limit === undefined || limit === null || limit === -1) {
    return { allowed: true, current: 0, limit: -1 };
  }

  if (limit === 0) {
    return { allowed: false, current: 0, limit: 0, reason: 'Feature disabled' };
  }

  const countFn = countFunctions[featureKey];
  let current = 0;
  if (countFn) {
    try {
      current = await countFn(tenantId);
    } catch {
      // Table doesn't exist yet
    }
  }

  return {
    allowed: current < limit,
    current,
    limit,
  };
}

module.exports = { checkPlanLimit, checkLimit };
