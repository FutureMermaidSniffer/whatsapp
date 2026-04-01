/**
 * @param { import("knex").Knex } knex
 */
exports.up = async function (knex) {
  await knex.schema.createTable('users', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table
      .uuid('tenant_id')
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE')
      .nullable();
    table.string('email').notNullable().unique();
    table.string('password_hash').notNullable();
    table.string('firstname').notNullable();
    table.string('lastname').notNullable();
    table.string('phone');
    table
      .enum('role', ['super_admin', 'tenant_admin', 'staff'])
      .notNullable()
      .defaultTo('staff');
    table.string('avatar_url');
    table
      .enum('status', ['active', 'inactive'])
      .notNullable()
      .defaultTo('active');
    table.timestamp('last_login_at');
    table.timestamps(true, true);
  });

  // Indexes
  await knex.raw('CREATE INDEX idx_users_tenant_id ON users (tenant_id)');
  await knex.raw('CREATE INDEX idx_users_email ON users (email)');
  await knex.raw('CREATE INDEX idx_users_role ON users (role)');
};

/**
 * @param { import("knex").Knex } knex
 */
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('users');
};
