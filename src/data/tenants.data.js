/**
 * Tenants data access layer.
 */

function tenantsData(db) {
  const TABLE = 'tenants';

  return {
    async findById(id) {
      return db(TABLE).where({ id }).first();
    },

    async findBySlug(slug) {
      return db(TABLE).where({ slug }).first();
    },

    async create({ name, slug, company_name, country, timezone, address, phone, email, status, settings }) {
      const [tenant] = await db(TABLE)
        .insert({
          name,
          slug,
          company_name: company_name || null,
          country: country || null,
          timezone: timezone || 'UTC',
          address: address || null,
          phone: phone || null,
          email: email || null,
          status: status || 'active',
          settings: settings || {},
        })
        .returning('*');
      return tenant;
    },

    async update(id, fields) {
      const [tenant] = await db(TABLE)
        .where({ id })
        .update({ ...fields, updated_at: db.fn.now() })
        .returning('*');
      return tenant;
    },

    async list({ page = 1, limit = 20, status, search } = {}) {
      const baseQuery = db(TABLE);

      if (status) baseQuery.where({ status });
      if (search) {
        baseQuery.where(function () {
          this.whereILike('name', `%${search}%`)
            .orWhereILike('slug', `%${search}%`)
            .orWhereILike('email', `%${search}%`)
            .orWhereILike('company_name', `%${search}%`);
        });
      }

      const offset = (page - 1) * limit;

      const dataQuery = baseQuery.clone()
        .orderBy('created_at', 'desc')
        .limit(limit)
        .offset(offset);

      const countQuery = baseQuery.clone()
        .count('* as count')
        .first();

      const [data, countResult] = await Promise.all([dataQuery, countQuery]);

      return { data, total: parseInt(countResult.count, 10), page, limit };
    },

    async delete(id) {
      return db(TABLE).where({ id }).del();
    },

    async slugExists(slug) {
      const row = await db(TABLE).where({ slug }).select('id').first();
      return !!row;
    },

    /**
     * Find a tenant by ID with subscription and usage stats.
     */
    async findByIdWithDetails(id) {
      const tenant = await db(TABLE).where({ id }).first();
      if (!tenant) return null;

      // Get subscription
      const subscription = await db('tenant_subscriptions')
        .select(
          'tenant_subscriptions.*',
          'plans.name as plan_name',
          'plans.slug as plan_slug',
          'plans.features as plan_features',
          'plans.is_free as plan_is_free'
        )
        .join('plans', 'tenant_subscriptions.plan_id', 'plans.id')
        .where('tenant_subscriptions.tenant_id', id)
        .whereIn('tenant_subscriptions.status', ['active', 'trial'])
        .first();

      // Get usage counts
      const [contactCount, userCount, waAccountCount] = await Promise.all([
        db('contacts').where({ tenant_id: id }).count('* as count').first().catch(() => ({ count: 0 })),
        db('users').where({ tenant_id: id, status: 'active' }).count('* as count').first(),
        db('whatsapp_accounts').where({ tenant_id: id }).count('* as count').first().catch(() => ({ count: 0 })),
      ]);

      return {
        ...tenant,
        subscription: subscription || null,
        usage: {
          contacts: parseInt(contactCount?.count || 0, 10),
          staff_members: parseInt(userCount?.count || 0, 10),
          whatsapp_numbers: parseInt(waAccountCount?.count || 0, 10),
        },
      };
    },

    /**
     * Check if tenant has an active subscription.
     */
    async hasActiveSubscription(id) {
      const sub = await db('tenant_subscriptions')
        .where({ tenant_id: id })
        .whereIn('status', ['active', 'trial'])
        .first();
      return !!sub;
    },

    /**
     * Count all tenants, optionally by status.
     */
    async count(filters = {}) {
      const query = db(TABLE);
      if (filters.status) query.where({ status: filters.status });
      const result = await query.count('* as count').first();
      return parseInt(result.count, 10);
    },
  };
}

module.exports = tenantsData;
