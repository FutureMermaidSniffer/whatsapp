/**
 * @param { import("knex").Knex } knex
 */
exports.up = async function (knex) {
  await knex.schema.createTable('plans', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    table.string('name').notNullable();
    table.string('slug').notNullable().unique();
    table.text('description');
    table.boolean('is_free').defaultTo(false);
    table.boolean('is_active').defaultTo(true);
    table.integer('sort_order').defaultTo(0);
    // Feature limits: {"contacts": 1000, "campaigns": 20, ...}
    // -1 = unlimited, 0 = disabled, >0 = limit
    table.jsonb('features').notNullable().defaultTo('{}');
    table.timestamps(true, true);
  });

  await knex.raw('CREATE INDEX idx_plans_slug ON plans (slug)');
  await knex.raw('CREATE INDEX idx_plans_is_active ON plans (is_active)');
};

/**
 * @param { import("knex").Knex } knex
 */
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('plans');
};
