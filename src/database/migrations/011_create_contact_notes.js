/**
 * @param { import("knex").Knex } knex
 */
exports.up = async function (knex) {
  await knex.schema.createTable('contact_notes', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.uuid('contact_id').references('id').inTable('contacts').onDelete('CASCADE').notNullable();
    table.uuid('user_id').references('id').inTable('users').onDelete('SET NULL').nullable();
    table.text('content').notNullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
  });

  await knex.raw('CREATE INDEX idx_contact_notes_contact_id ON contact_notes (contact_id)');
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('contact_notes');
};
