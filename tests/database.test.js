const request = require('supertest');
const createApp = require('../src/app');
const { db, migrateUp, seedRun, cleanTables, destroyConnection } = require('./helpers');

let app;

beforeAll(async () => {
  await migrateUp();
  await seedRun();
  app = createApp(db);
});

afterAll(async () => {
  await cleanTables();
  await destroyConnection();
});

describe('Database Connection', () => {
  it('should connect to the test database', async () => {
    const result = await db.raw('SELECT current_database() AS db');
    expect(result.rows[0].db).toBe('whatsapp_saas_test');
  });

  it('should have created the tenants table', async () => {
    const result = await db.raw(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'tenants'
    `);
    expect(result.rows).toHaveLength(1);
  });

  it('should have created the users table', async () => {
    const result = await db.raw(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'users'
    `);
    expect(result.rows).toHaveLength(1);
  });

  it('should have created the permissions table', async () => {
    const result = await db.raw(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'permissions'
    `);
    expect(result.rows).toHaveLength(1);
  });

  it('should have created roles, role_permissions, user_roles tables', async () => {
    const result = await db.raw(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name IN ('roles', 'role_permissions', 'user_roles')
      ORDER BY table_name
    `);
    expect(result.rows).toHaveLength(3);
  });

  it('should have created refresh_tokens table', async () => {
    const result = await db.raw(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'refresh_tokens'
    `);
    expect(result.rows).toHaveLength(1);
  });

  it('should have created audit_logs table', async () => {
    const result = await db.raw(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'audit_logs'
    `);
    expect(result.rows).toHaveLength(1);
  });
});

describe('Seeds', () => {
  it('should have seeded permissions', async () => {
    const permissions = await db('permissions').select('*');
    expect(permissions.length).toBeGreaterThan(30);
  });

  it('should have seeded permissions with proper groups', async () => {
    const groups = await db('permissions').distinct('group_name').pluck('group_name');
    expect(groups).toEqual(
      expect.arrayContaining([
        'Contacts',
        'Conversations',
        'Campaigns',
        'Templates',
        'Bots',
        'AI',
        'Team',
        'Roles',
      ])
    );
  });

  it('should have created super admin user', async () => {
    const admin = await db('users')
      .where({ email: 'admin@whatsapp-saas.local' })
      .first();
    expect(admin).toBeTruthy();
    expect(admin.role).toBe('super_admin');
    expect(admin.tenant_id).toBeNull();
  });
});

describe('GET /health with DB', () => {
  it('should return database status as connected', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });
});

describe('Schema Constraints', () => {
  it('should enforce unique tenant slug', async () => {
    await db('tenants').insert({
      name: 'Test Tenant',
      slug: 'unique-slug',
      status: 'active',
    });

    await expect(
      db('tenants').insert({
        name: 'Another Tenant',
        slug: 'unique-slug',
        status: 'active',
      })
    ).rejects.toThrow();

    // Clean up
    await db('tenants').where({ slug: 'unique-slug' }).del();
  });

  it('should enforce unique user email', async () => {
    const tenant = await db('tenants')
      .insert({
        name: 'Email Test Tenant',
        slug: 'email-test',
        status: 'active',
      })
      .returning('*');

    await db('users').insert({
      tenant_id: tenant[0].id,
      email: 'unique@test.com',
      password_hash: 'hash',
      firstname: 'Test',
      lastname: 'User',
      role: 'staff',
    });

    await expect(
      db('users').insert({
        tenant_id: tenant[0].id,
        email: 'unique@test.com',
        password_hash: 'hash',
        firstname: 'Another',
        lastname: 'User',
        role: 'staff',
      })
    ).rejects.toThrow();

    // Clean up
    await db('users').where({ email: 'unique@test.com' }).del();
    await db('tenants').where({ slug: 'email-test' }).del();
  });

  it('should cascade delete users when tenant is deleted', async () => {
    const [tenant] = await db('tenants')
      .insert({
        name: 'Cascade Test',
        slug: 'cascade-test',
        status: 'active',
      })
      .returning('*');

    await db('users').insert({
      tenant_id: tenant.id,
      email: 'cascade@test.com',
      password_hash: 'hash',
      firstname: 'Cascade',
      lastname: 'User',
      role: 'staff',
    });

    // Delete tenant — should cascade to user
    await db('tenants').where({ id: tenant.id }).del();

    const user = await db('users').where({ email: 'cascade@test.com' }).first();
    expect(user).toBeUndefined();
  });
});
