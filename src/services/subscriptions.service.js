/**
 * Subscriptions service — business logic for managing tenant subscriptions.
 */
const { NotFoundError } = require('../utils/AppError');

function subscriptionsService({ subscriptionsData, plansData, tenantsData }) {
  return {
    async list(query) {
      return subscriptionsData.list(query);
    },

    async getByTenantId(tenantId) {
      const tenant = await tenantsData.findById(tenantId);
      if (!tenant) throw new NotFoundError('Tenant');

      const subscription = await subscriptionsData.findByTenantId(tenantId);
      return { tenant, subscription: subscription || null };
    },

    async assign({ tenantId, planId, status, startsAt, endsAt, trialEndsAt, assignedBy, notes }) {
      // Verify tenant exists
      const tenant = await tenantsData.findById(tenantId);
      if (!tenant) throw new NotFoundError('Tenant');

      // Verify plan exists
      const plan = await plansData.findById(planId);
      if (!plan) throw new NotFoundError('Plan');

      return subscriptionsData.assign({
        tenantId,
        planId,
        status,
        startsAt,
        endsAt,
        trialEndsAt,
        assignedBy,
        notes,
      });
    },

    async update(tenantId, data) {
      const tenant = await tenantsData.findById(tenantId);
      if (!tenant) throw new NotFoundError('Tenant');

      const updateFields = {};
      if (data.planId) {
        const plan = await plansData.findById(data.planId);
        if (!plan) throw new NotFoundError('Plan');
        updateFields.plan_id = data.planId;
      }
      if (data.status !== undefined) updateFields.status = data.status;
      if (data.endsAt !== undefined) updateFields.ends_at = data.endsAt;
      if (data.trialEndsAt !== undefined) updateFields.trial_ends_at = data.trialEndsAt;
      if (data.notes !== undefined) updateFields.notes = data.notes;

      const subscription = await subscriptionsData.update(tenantId, updateFields);
      if (!subscription) throw new NotFoundError('Subscription');
      return subscription;
    },

    async cancel(tenantId) {
      const tenant = await tenantsData.findById(tenantId);
      if (!tenant) throw new NotFoundError('Tenant');

      const count = await subscriptionsData.cancel(tenantId);
      if (!count) throw new NotFoundError('Active subscription');
      return { message: 'Subscription cancelled successfully' };
    },

    /**
     * Tenant-facing: get own subscription with usage counts.
     */
    async getOwnSubscription(tenantId, db) {
      const subscription = await subscriptionsData.findByTenantId(tenantId);
      if (!subscription) {
        return { subscription: null, usage: {} };
      }

      const features = subscription.plan_features || {};
      const usage = {};

      // Count current usage for each feature
      for (const key of Object.keys(features)) {
        const limit = features[key];
        let current = 0;

        try {
          const tableMap = {
            contacts: 'contacts',
            campaigns: 'campaigns',
            staff_members: null, // special
            conversations: 'conversations',
            ai_prompts: 'ai_prompts',
            canned_replies: 'canned_replies',
            template_bots: 'template_bots',
            message_bots: 'message_bots',
          };

          if (key === 'staff_members') {
            const [{ count }] = await db('users')
              .where({ tenant_id: tenantId, role: 'staff', status: 'active' })
              .count('* as count');
            current = parseInt(count, 10);
          } else if (tableMap[key]) {
            try {
              const [{ count }] = await db(tableMap[key])
                .where({ tenant_id: tenantId })
                .count('* as count');
              current = parseInt(count, 10);
            } catch {
              current = 0; // Table may not exist yet
            }
          }
        } catch {
          current = 0;
        }

        usage[key] = { current, limit };
      }

      return { subscription, usage };
    },
  };
}

module.exports = subscriptionsService;
