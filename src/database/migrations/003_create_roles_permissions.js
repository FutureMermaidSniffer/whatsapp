/**
 * @param { import("knex").Knex } knex
 */
exports.up = async function (knex) {
  // Permissions table (global, not tenant-scoped)
  await knex.schema.createTable('permissions', (table) => {
    table.increments('id').primary();
    table.string('key').notNullable().unique();
    table.string('group_name').notNullable();
    table.string('description');
  });

  // Roles table (tenant-scoped)
  await knex.schema.createTable('roles', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table
      .uuid('tenant_id')
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE')
      .notNullable();
    table.string('name').notNullable();
    table.string('description');
    table.boolean('is_system').defaultTo(false);
    table.timestamp('created_at').defaultTo(knex.fn.now());

    // A tenant cannot have duplicate role names
    table.unique(['tenant_id', 'name']);
  });

  // Role-permission join table
  await knex.schema.createTable('role_permissions', (table) => {
    table
      .uuid('role_id')
      .references('id')
      .inTable('roles')
      .onDelete('CASCADE')
      .notNullable();
    table
      .integer('permission_id')
      .unsigned()
      .references('id')
      .inTable('permissions')
      .onDelete('CASCADE')
      .notNullable();
    table.primary(['role_id', 'permission_id']);
  });

  // User-role join table
  await knex.schema.createTable('user_roles', (table) => {
    table
      .uuid('user_id')
      .references('id')
      .inTable('users')
      .onDelete('CASCADE')
      .notNullable();
    table
      .uuid('role_id')
      .references('id')
      .inTable('roles')
      .onDelete('CASCADE')
      .notNullable();
    table.primary(['user_id', 'role_id']);
  });

  // Indexes
  await knex.raw('CREATE INDEX idx_roles_tenant_id ON roles (tenant_id)');
  await knex.raw('CREATE INDEX idx_user_roles_user_id ON user_roles (user_id)');
  await knex.raw('CREATE INDEX idx_user_roles_role_id ON user_roles (role_id)');
};

/**
 * @param { import("knex").Knex } knex
 */
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('user_roles');
  await knex.schema.dropTableIfExists('role_permissions');
  await knex.schema.dropTableIfExists('roles');
  await knex.schema.dropTableIfExists('permissions');
};
