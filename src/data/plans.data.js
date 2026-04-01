/**
 * Plans data access layer.
 */

function plansData(db) {
  const TABLE = 'plans';

  return {
    async findById(id) {
      return db(TABLE).where({ id }).first();
    },

    async findBySlug(slug) {
      return db(TABLE).where({ slug }).first();
    },

    async create(data) {
      const [plan] = await db(TABLE).insert(data).returning('*');
      return plan;
    },

    async update(id, fields) {
      const [plan] = await db(TABLE)
        .where({ id })
        .update({ ...fields, updated_at: db.fn.now() })
        .returning('*');
      return plan;
    },

    async delete(id) {
      return db(TABLE).where({ id }).del();
    },

    async list({ activeOnly = false } = {}) {
      const query = db(TABLE).orderBy('sort_order', 'asc');
      if (activeOnly) query.where({ is_active: true });
      return query;
    },

    async slugExists(slug) {
      const row = await db(TABLE).where({ slug }).select('id').first();
      return !!row;
    },

    async hasActiveSubscriptions(planId) {
      const [{ count }] = await db('tenant_subscriptions')
        .where({ plan_id: planId })
        .whereIn('status', ['active', 'trial'])
        .count('* as count');
      return parseInt(count, 10) > 0;
    },
  };
}

module.exports = plansData;
