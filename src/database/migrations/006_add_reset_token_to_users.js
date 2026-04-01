/**
 * Add password reset token columns to users table.
 * @param { import("knex").Knex } knex
 */
exports.up = async function (knex) {
  await knex.schema.alterTable('users', (table) => {
    table.string('reset_token_hash').nullable();
    table.timestamp('reset_token_expires').nullable();
  });
};

/**
 * @param { import("knex").Knex } knex
 */
exports.down = async function (knex) {
  await knex.schema.alterTable('users', (table) => {
    table.dropColumn('reset_token_hash');
    table.dropColumn('reset_token_expires');
  });
};
