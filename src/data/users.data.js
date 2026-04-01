/**
 * Users data access layer.
 * All queries that touch the `users` table.
 */

function usersData(db) {
  const TABLE = 'users';

  return {
    async findByEmail(email) {
      return db(TABLE).where({ email: email.toLowerCase() }).first();
    },

    async findById(id) {
      return db(TABLE).where({ id }).first();
    },

    async findByIdWithTenant(id) {
      return db(TABLE)
        .select(
          'users.*',
          'tenants.name as tenant_name',
          'tenants.slug as tenant_slug',
          'tenants.status as tenant_status',
          'tenants.settings as tenant_settings'
        )
        .leftJoin('tenants', 'users.tenant_id', 'tenants.id')
        .where('users.id', id)
        .first();
    },

    async create({ email, password_hash, firstname, lastname, phone, role, tenant_id, status }) {
      const [user] = await db(TABLE)
        .insert({
          email: email.toLowerCase(),
          password_hash,
          firstname,
          lastname,
          phone: phone || null,
          role: role || 'staff',
          tenant_id: tenant_id || null,
          status: status || 'active',
        })
        .returning('*');
      return user;
    },

    async update(id, fields) {
      const [user] = await db(TABLE)
        .where({ id })
        .update({ ...fields, updated_at: db.fn.now() })
        .returning('*');
      return user;
    },

    async updateLastLogin(id) {
      return db(TABLE)
        .where({ id })
        .update({ last_login_at: db.fn.now() });
    },

    async getPermissions(userId) {
      return db('user_roles')
        .join('role_permissions', 'user_roles.role_id', 'role_permissions.role_id')
        .join('permissions', 'role_permissions.permission_id', 'permissions.id')
        .where('user_roles.user_id', userId)
        .pluck('permissions.key');
    },

    async assignRole(userId, roleId) {
      await db('user_roles')
        .insert({ user_id: userId, role_id: roleId })
        .onConflict(['user_id', 'role_id'])
        .ignore();
    },

    async countByTenantAndRole(tenantId, role) {
      const [{ count }] = await db(TABLE)
        .where({ tenant_id: tenantId, role, status: 'active' })
        .count('* as count');
      return parseInt(count, 10);
    },

    async findByResetToken(tokenHash) {
      return db(TABLE)
        .where({ reset_token_hash: tokenHash })
        .where('reset_token_expires', '>', db.fn.now())
        .first();
    },

    /**
     * Find the tenant_admin user for a given tenant.
     */
    async findTenantAdmin(tenantId) {
      return db(TABLE)
        .where({ tenant_id: tenantId, role: 'tenant_admin' })
        .first();
    },

    /**
     * List users for a tenant with pagination.
     */
    async listByTenant(tenantId, { page = 1, limit = 20, role, status, search } = {}) {
      const baseQuery = db(TABLE).where({ tenant_id: tenantId });

      if (role) baseQuery.where({ role });
      if (status) baseQuery.where({ status });
      if (search) {
        baseQuery.where(function () {
          this.whereILike('firstname', `%${search}%`)
            .orWhereILike('lastname', `%${search}%`)
            .orWhereILike('email', `%${search}%`);
        });
      }

      const offset = (page - 1) * limit;

      const dataQuery = baseQuery.clone()
        .select('id', 'email', 'firstname', 'lastname', 'phone', 'role', 'avatar_url', 'status', 'last_login_at', 'created_at')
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

module.exports = usersData;
