const bcrypt = require('bcryptjs');

/**
 * Create default super admin user.
 * Super admin has no tenant_id (null) and role=super_admin.
 *
 * @param { import("knex").Knex } knex
 */
exports.seed = async function (knex) {
  // Check if super admin already exists
  const existing = await knex('users')
    .where({ email: 'admin@whatsapp-saas.local' })
    .first();

  if (existing) {
    return; // Don't re-create
  }

  const passwordHash = await bcrypt.hash('Admin@123456', 12);

  await knex('users').insert({
    email: 'admin@whatsapp-saas.local',
    password_hash: passwordHash,
    firstname: 'Super',
    lastname: 'Admin',
    role: 'super_admin',
    tenant_id: null,
    status: 'active',
  });
};
