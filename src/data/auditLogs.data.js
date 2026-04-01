/**
 * Audit logs data access layer.
 */

function auditLogsData(db) {
  const TABLE = 'audit_logs';

  return {
    async create({ userId, tenantId, action, entityType, entityId, oldValues, newValues, ipAddress }) {
      const [log] = await db(TABLE)
        .insert({
          user_id: userId || null,
          tenant_id: tenantId || null,
          action,
          entity_type: entityType || null,
          entity_id: entityId || null,
          old_values: oldValues || null,
          new_values: newValues || null,
          ip_address: ipAddress || null,
        })
        .returning('*');
      return log;
    },

    async list({ tenantId, userId, action, entityType, page = 1, limit = 20 } = {}) {
      const baseQuery = db(TABLE);

      if (tenantId) baseQuery.where({ tenant_id: tenantId });
      if (userId) baseQuery.where({ user_id: userId });
      if (action) baseQuery.where({ action });
      if (entityType) baseQuery.where({ entity_type: entityType });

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
  };
}

module.exports = auditLogsData;
