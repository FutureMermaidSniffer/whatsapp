/**
 * @param { import("knex").Knex } knex
 */
exports.up = async function (knex) {
  await knex.schema.createTable('contact_groups', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.uuid('tenant_id').references('id').inTable('tenants').onDelete('CASCADE').notNullable();
    table.string('name').notNullable();
    table.string('description');
    table.string('color').defaultTo('#6B7280');
    table.timestamps(true, true);
    table.unique(['tenant_id', 'name']);
  });

  await knex.schema.createTable('contact_group_members', (table) => {
    table.uuid('contact_id').references('id').inTable('contacts').onDelete('CASCADE').notNullable();
    table.uuid('group_id').references('id').inTable('contact_groups').onDelete('CASCADE').notNullable();
    table.timestamp('added_at').defaultTo(knex.fn.now());
    table.primary(['contact_id', 'group_id']);
  });

  await knex.raw('CREATE INDEX idx_group_members_group_id ON contact_group_members (group_id)');
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('contact_group_members');
  await knex.schema.dropTableIfExists('contact_groups');
};
