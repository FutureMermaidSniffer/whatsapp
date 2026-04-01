/**
 * Shared test helpers for database integration tests.
 * Provides a knex instance connected to the test database,
 * and utilities for migrating/seeding/cleaning between tests.
 */
const knex = require('knex');
const knexfile = require('../knexfile');

const db = knex(knexfile.test);

/**
 * Run all migrations on the test database.
 */
async function migrateUp() {
  await db.migrate.latest();
}

/**
 * Rollback all migrations on the test database.
 */
async function migrateDown() {
  await db.migrate.rollback(undefined, true);
}

/**
 * Run seed files on the test database.
 */
async function seedRun() {
  await db.seed.run();
}

/**
 * Truncate all tenant-scoped tables (for between-test cleanup).
 * Does NOT truncate permissions (seeded data).
 */
async function cleanTables() {
  const tables = [
    'templates',
    'webhook_logs',
    'whatsapp_accounts',
    'contact_notes',
    'contact_group_members',
    'contact_groups',
    'contacts',
    'contact_statuses',
    'contact_sources',
    'tenant_subscriptions',
    'audit_logs',
    'refresh_tokens',
    'user_roles',
    'role_permissions',
    'roles',
    'users',
    'plans',
    'tenants',
  ];

  for (const table of tables) {
    await db.raw(`TRUNCATE TABLE "${table}" CASCADE`);
  }
}

/**
 * Destroy the knex connection (call in afterAll).
 */
async function destroyConnection() {
  await db.destroy();
}

module.exports = {
  db,
  migrateUp,
  migrateDown,
  seedRun,
  cleanTables,
  destroyConnection,
};
