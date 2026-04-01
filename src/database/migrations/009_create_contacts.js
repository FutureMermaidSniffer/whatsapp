/**
 * @param { import("knex").Knex } knex
 */
exports.up = async function (knex) {
  // Sources
  await knex.schema.createTable('contact_sources', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.uuid('tenant_id').references('id').inTable('tenants').onDelete('CASCADE').notNullable();
    table.string('name').notNullable();
    table.string('description');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.unique(['tenant_id', 'name']);
  });

  // Statuses
  await knex.schema.createTable('contact_statuses', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.uuid('tenant_id').references('id').inTable('tenants').onDelete('CASCADE').notNullable();
    table.string('name').notNullable();
    table.string('color').defaultTo('#6B7280');
    table.integer('sort_order').defaultTo(0);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.unique(['tenant_id', 'name']);
  });

  // Contacts
  await knex.schema.createTable('contacts', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.uuid('tenant_id').references('id').inTable('tenants').onDelete('CASCADE').notNullable();
    table.string('phone').notNullable();
    table.string('email');
    table.string('firstname');
    table.string('lastname');
    table.enum('type', ['lead', 'customer']).notNullable().defaultTo('lead');
    table.uuid('source_id').references('id').inTable('contact_sources').onDelete('SET NULL').nullable();
    table.uuid('status_id').references('id').inTable('contact_statuses').onDelete('SET NULL').nullable();
    table.string('country');
    table.string('avatar_url');
    table.jsonb('custom_fields').defaultTo('{}');
    table.boolean('opted_in').notNullable().defaultTo(true);
    table.timestamp('opted_out_at').nullable();
    table.boolean('dnd').notNullable().defaultTo(false);
    table.timestamps(true, true);
    table.unique(['tenant_id', 'phone']);
  });

  await knex.raw('CREATE INDEX idx_contacts_tenant_id ON contacts (tenant_id)');
  await knex.raw('CREATE INDEX idx_contacts_phone ON contacts (phone)');
  await knex.raw('CREATE INDEX idx_contacts_type ON contacts (tenant_id, type)');
  await knex.raw('CREATE INDEX idx_contacts_opted_in ON contacts (tenant_id, opted_in)');
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('contacts');
  await knex.schema.dropTableIfExists('contact_statuses');
  await knex.schema.dropTableIfExists('contact_sources');
};
