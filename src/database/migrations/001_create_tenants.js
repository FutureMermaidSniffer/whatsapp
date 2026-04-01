/**
 * @param { import("knex").Knex } knex
 */
exports.up = async function (knex) {
  // Enable UUID extension
  await knex.raw('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');

  await knex.schema.createTable('tenants', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.string('name').notNullable();
    table.string('slug').notNullable().unique();
    table.string('company_name');
    table.string('country');
    table.string('timezone').defaultTo('UTC');
    table.text('address');
    table.string('phone');
    table.string('email');
    table
      .enum('status', ['active', 'inactive', 'suspended'])
      .notNullable()
      .defaultTo('active');
    table.jsonb('settings').defaultTo('{}');
    table.timestamps(true, true);
  });

  // Index on slug for fast tenant resolution
  await knex.raw('CREATE INDEX idx_tenants_slug ON tenants (slug)');
  await knex.raw('CREATE INDEX idx_tenants_status ON tenants (status)');
};

/**
 * @param { import("knex").Knex } knex
 */
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('tenants');
};
