/**
 * @param { import("knex").Knex } knex
 *
 * Whapi.Cloud linked-device channel schema.
 * Each tenant can connect multiple WhatsApp numbers via Whapi channel tokens.
 * The token is stored AES-256-GCM encrypted at rest.
 */
exports.up = async function (knex) {
  await knex.schema.createTable('whatsapp_accounts', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.uuid('tenant_id').references('id').inTable('tenants').onDelete('CASCADE').notNullable();
    // Whapi channel token stored encrypted: "iv:authTag:ciphertext" (all base64)
    table.text('channel_token_encrypted').notNullable();
    // Populated from GET /health response
    table.string('channel_id');          // Whapi internal channel identifier
    table.string('phone_number').unique(); // e.g. '+15551234567' — globally unique across all tenants
    table.string('display_name');        // verified_name from WhatsApp
    table.string('label');               // human-readable label, e.g. "Sales", "Support"
    table.enum('status', ['active', 'loading', 'inactive', 'error']).notNullable().defaultTo('loading');
    table.text('error_message').nullable();
    table.timestamp('last_verified_at').nullable();
    table.timestamps(true, true);
  });

  await knex.raw('CREATE INDEX idx_wa_accounts_tenant ON whatsapp_accounts (tenant_id)');
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('whatsapp_accounts');
};
