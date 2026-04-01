/**
 * Plans service — business logic for plan CRUD.
 */
const { ConflictError, NotFoundError } = require('../utils/AppError');

function plansService({ plansData }) {
  function slugify(name) {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  return {
    async list({ activeOnly = false } = {}) {
      return plansData.list({ activeOnly });
    },

    async getById(id) {
      const plan = await plansData.findById(id);
      if (!plan) throw new NotFoundError('Plan');
      return plan;
    },

    async create(data) {
      const slug = slugify(data.name);

      // Check unique slug
      let finalSlug = slug;
      let suffix = 0;
      while (await plansData.slugExists(finalSlug)) {
        suffix++;
        finalSlug = `${slug}-${suffix}`;
      }

      return plansData.create({
        name: data.name,
        slug: finalSlug,
        description: data.description || null,
        is_free: data.is_free || false,
        is_active: data.is_active !== undefined ? data.is_active : true,
        sort_order: data.sort_order || 0,
        features: data.features || {},
      });
    },

    async update(id, data) {
      const plan = await plansData.findById(id);
      if (!plan) throw new NotFoundError('Plan');

      const updateFields = {};
      if (data.name !== undefined) updateFields.name = data.name;
      if (data.description !== undefined) updateFields.description = data.description;
      if (data.is_free !== undefined) updateFields.is_free = data.is_free;
      if (data.is_active !== undefined) updateFields.is_active = data.is_active;
      if (data.sort_order !== undefined) updateFields.sort_order = data.sort_order;
      if (data.features !== undefined) updateFields.features = data.features;

      return plansData.update(id, updateFields);
    },

    async delete(id) {
      const plan = await plansData.findById(id);
      if (!plan) throw new NotFoundError('Plan');

      const hasActive = await plansData.hasActiveSubscriptions(id);
      if (hasActive) {
        throw new ConflictError('Cannot delete plan with active subscriptions');
      }

      await plansData.delete(id);
      return { message: 'Plan deleted successfully' };
    },
  };
}

module.exports = plansService;
