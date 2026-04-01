/**
 * @param { import("knex").Knex } knex
 */
exports.up = async function (knex) {
  await knex.schema.createTable('tenant_subscriptions', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table
      .uuid('tenant_id')
      .references('id')
      .inTable('tenants')
      .onDelete('CASCADE')
      .notNullable()
      .unique(); // One active subscription per tenant
    table
      .uuid('plan_id')
      .references('id')
      .inTable('plans')
      .onDelete('RESTRICT')
      .notNullable();
    table
      .enum('status', ['active', 'trial', 'paused', 'expired', 'cancelled'])
      .notNullable()
      .defaultTo('active');
    table.timestamp('starts_at').notNullable();
    table.timestamp('ends_at');
    table.timestamp('trial_ends_at');
    table
      .uuid('assigned_by')
      .references('id')
      .inTable('users')
      .onDelete('SET NULL');
    table.text('notes');
    table.timestamps(true, true);
  });

  await knex.raw('CREATE INDEX idx_tenant_subscriptions_tenant_id ON tenant_subscriptions (tenant_id)');
  await knex.raw('CREATE INDEX idx_tenant_subscriptions_status ON tenant_subscriptions (status)');
};

/**
 * @param { import("knex").Knex } knex
 */
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('tenant_subscriptions');
};
