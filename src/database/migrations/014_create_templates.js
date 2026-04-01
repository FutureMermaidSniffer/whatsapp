/**
 * Migration: create_templates
 *
 * Local message templates library. No Meta approval flow needed — Whapi
 * lets us send arbitrary text. Templates are stored locally and used by
 * campaigns and one-off messaging.
 *
 * @param { import("knex").Knex } knex
 */
exports.up = async function (knex) {
  await knex.schema.createTable('templates', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.uuid('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE');

    t.string('name', 255).notNullable();
    t.string('category', 50).notNullable().defaultTo('marketing');
    // marketing | utility | authentication | other
    t.string('language', 10).notNullable().defaultTo('en');

    // Body with {{1}} / {{variable_name}} style placeholders
    t.text('body').notNullable();

    // Variable definitions: [{index: 1, name: 'first_name', example: 'John'}]
    t.jsonb('variables').notNullable().defaultTo('[]');

    // Optional header: {type: 'text'|'image'|'video', content: '...'}
    t.jsonb('header').nullable();

    t.text('footer').nullable();

    t.enum('status', ['active', 'inactive']).notNullable().defaultTo('active');

    t.uuid('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');

    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());

    // A tenant cannot have two templates with the same name
    t.unique(['tenant_id', 'name']);
  });

  await knex.schema.raw(
    "CREATE INDEX templates_tenant_id_idx ON templates(tenant_id)"
  );
  await knex.schema.raw(
    "CREATE INDEX templates_status_idx ON templates(status)"
  );
  await knex.schema.raw(
    "CREATE INDEX templates_category_idx ON templates(category)"
  );
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('templates');
};
