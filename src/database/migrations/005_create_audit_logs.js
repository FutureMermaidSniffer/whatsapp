/**
 * @param { import("knex").Knex } knex
 */
exports.up = async function (knex) {
  await knex.schema.createTable('audit_logs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table
      .uuid('user_id')
      .references('id')
      .inTable('users')
      .onDelete('SET NULL')
      .nullable();
    table.uuid('tenant_id').nullable();
    table.string('action').notNullable(); // e.g., 'user.login', 'contact.create', 'campaign.send'
    table.string('entity_type'); // e.g., 'user', 'contact', 'campaign'
    table.uuid('entity_id');
    table.jsonb('old_values');
    table.jsonb('new_values');
    table.string('ip_address');
    table.timestamp('created_at').defaultTo(knex.fn.now());
  });

  // Indexes for common queries
  await knex.raw('CREATE INDEX idx_audit_logs_tenant_id ON audit_logs (tenant_id)');
  await knex.raw('CREATE INDEX idx_audit_logs_user_id ON audit_logs (user_id)');
  await knex.raw('CREATE INDEX idx_audit_logs_action ON audit_logs (action)');
  await knex.raw('CREATE INDEX idx_audit_logs_created_at ON audit_logs (created_at DESC)');
};

/**
 * @param { import("knex").Knex } knex
 */
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('audit_logs');
};
