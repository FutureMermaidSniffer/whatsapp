/**
 * @param { import("knex").Knex } knex
 */
exports.up = async function (knex) {
  await knex.schema.createTable('webhook_logs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.uuid('tenant_id').references('id').inTable('tenants').onDelete('CASCADE').nullable();
    table.uuid('whatsapp_account_id').references('id').inTable('whatsapp_accounts').onDelete('SET NULL').nullable();
    table.string('event_type').notNullable();
    table.jsonb('payload').notNullable().defaultTo('{}');
    table.enum('status', ['received', 'processed', 'failed']).notNullable().defaultTo('received');
    table.text('error_message').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
  });

  await knex.raw('CREATE INDEX idx_webhook_logs_tenant ON webhook_logs (tenant_id)');
  await knex.raw('CREATE INDEX idx_webhook_logs_account ON webhook_logs (whatsapp_account_id)');
  await knex.raw('CREATE INDEX idx_webhook_logs_event_type ON webhook_logs (event_type)');
  await knex.raw('CREATE INDEX idx_webhook_logs_created_at ON webhook_logs (created_at)');
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('webhook_logs');
};
