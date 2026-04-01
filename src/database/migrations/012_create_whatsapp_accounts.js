/**
 * @param { import("knex").Knex } knex
 *
 * Whapi.Cloud linked-device channel schema.
 * Each tenant connects their WhatsApp number via a Whapi channel token.
 * The token is stored AES-256-GCM encrypted at rest.
 */
exports.up = async function (knex) {
  await knex.schema.createTable('whatsapp_accounts', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.uuid('tenant_id').references('id').inTable('tenants').onDelete('CASCADE').notNullable().unique();
    // Whapi channel token stored encrypted: "iv:authTag:ciphertext" (all base64)
    table.text('channel_token_encrypted').notNullable();
    // Populated from GET /health response
    table.string('channel_id');          // Whapi internal channel identifier
    table.string('phone_number');        // e.g. '15551234567'
    table.string('display_name');        // verified_name from WhatsApp
    table.enum('status', ['active', 'loading', 'inactive', 'error']).notNullable().defaultTo('loading');
    table.text('error_message').nullable();
    table.timestamp('last_verified_at').nullable();
    table.timestamps(true, true);
  });
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('whatsapp_accounts');
};
