/**
 * Tenant subscriptions data access layer.
 */

function subscriptionsData(db) {
  const TABLE = 'tenant_subscriptions';

  return {
    async findByTenantId(tenantId) {
      return db(TABLE)
        .select(
          'tenant_subscriptions.*',
          'plans.name as plan_name',
          'plans.slug as plan_slug',
          'plans.features as plan_features',
          'plans.is_free as plan_is_free'
        )
        .join('plans', 'tenant_subscriptions.plan_id', 'plans.id')
        .where('tenant_subscriptions.tenant_id', tenantId)
        .whereIn('tenant_subscriptions.status', ['active', 'trial'])
        .first();
    },

    async findById(id) {
      return db(TABLE)
        .select(
          'tenant_subscriptions.*',
          'plans.name as plan_name',
          'plans.slug as plan_slug',
          'plans.features as plan_features'
        )
        .join('plans', 'tenant_subscriptions.plan_id', 'plans.id')
        .where('tenant_subscriptions.id', id)
        .first();
    },

    async assign({ tenantId, planId, status, startsAt, endsAt, trialEndsAt, assignedBy, notes }) {
      // Expire any existing active subscription first
      await db(TABLE)
        .where({ tenant_id: tenantId })
        .whereIn('status', ['active', 'trial'])
        .update({ status: 'expired', updated_at: db.fn.now() });

      const [subscription] = await db(TABLE)
        .insert({
          tenant_id: tenantId,
          plan_id: planId,
          status: status || 'active',
          starts_at: startsAt || new Date(),
          ends_at: endsAt || null,
          trial_ends_at: trialEndsAt || null,
          assigned_by: assignedBy || null,
          notes: notes || null,
        })
        .onConflict('tenant_id')
        .merge() // Upsert — replace on conflict
        .returning('*');
      return subscription;
    },

    async update(tenantId, fields) {
      const [subscription] = await db(TABLE)
        .where({ tenant_id: tenantId })
        .whereIn('status', ['active', 'trial'])
        .update({ ...fields, updated_at: db.fn.now() })
        .returning('*');
      return subscription;
    },

    async cancel(tenantId) {
      return db(TABLE)
        .where({ tenant_id: tenantId })
        .whereIn('status', ['active', 'trial'])
        .update({ status: 'cancelled', updated_at: db.fn.now() });
    },

    async list({ page = 1, limit = 20, status } = {}) {
      const baseQuery = db(TABLE)
        .join('plans', 'tenant_subscriptions.plan_id', 'plans.id')
        .join('tenants', 'tenant_subscriptions.tenant_id', 'tenants.id');

      if (status) baseQuery.where('tenant_subscriptions.status', status);

      const offset = (page - 1) * limit;

      const dataQuery = baseQuery.clone()
        .select(
          'tenant_subscriptions.*',
          'plans.name as plan_name',
          'tenants.name as tenant_name',
          'tenants.slug as tenant_slug'
        )
        .orderBy('tenant_subscriptions.created_at', 'desc')
        .limit(limit)
        .offset(offset);

      const countQuery = baseQuery.clone()
        .count('tenant_subscriptions.id as count')
        .first();

      const [data, countResult] = await Promise.all([dataQuery, countQuery]);

      return { data, total: parseInt(countResult.count, 10), page, limit };
    },
  };
}

module.exports = subscriptionsData;
