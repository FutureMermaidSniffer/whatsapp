const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');
const config = require('../src/config');
const resolveTenant = require('../src/middleware/resolveTenant');
const requirePermission = require('../src/middleware/requirePermission');
const { checkPlanLimit } = require('../src/middleware/checkPlanLimit');
const { authenticate } = require('../src/middleware/authenticate');
const errorHandler = require('../src/middleware/errorHandler');
const { db, migrateUp, seedRun, cleanTables, destroyConnection } = require('./helpers');

let testTenant;
let testUser;
let testPlan;
let accessToken;

beforeAll(async () => {
  await migrateUp();
  await seedRun();

  // Create test tenant
  [testTenant] = await db('tenants')
    .insert({
      name: 'Middleware Test Tenant',
      slug: 'middleware-test',
      status: 'active',
    })
    .returning('*');

  // Create test plan with limits
  [testPlan] = await db('plans')
    .insert({
      name: 'Test Plan',
      slug: 'test-plan',
      is_active: true,
      features: {
        contacts: 5,
        campaigns: 2,
        staff_members: 3,
        conversations: -1, // unlimited
        ai_prompts: 0, // disabled
      },
    })
    .returning('*');

  // Create subscription
  await db('tenant_subscriptions').insert({
    tenant_id: testTenant.id,
    plan_id: testPlan.id,
    status: 'active',
    starts_at: new Date(),
  });

  // Create test user
  [testUser] = await db('users')
    .insert({
      tenant_id: testTenant.id,
      email: 'middleware-test@test.com',
      password_hash: 'hash',
      firstname: 'Test',
      lastname: 'User',
      role: 'tenant_admin',
      status: 'active',
    })
    .returning('*');

  // Generate access token
  accessToken = jwt.sign(
    {
      sub: testUser.id,
      email: testUser.email,
      role: testUser.role,
      tenantId: testUser.tenant_id,
    },
    config.JWT_SECRET,
    { expiresIn: '15m' }
  );
});

afterAll(async () => {
  await cleanTables();
  await destroyConnection();
});

// --- RESOLVE TENANT TESTS ---

describe('resolveTenant middleware', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.get(
      '/api/v1/:tenantSlug/test',
      authenticate,
      resolveTenant(db),
      (req, res) => {
        res.json({ tenant: req.tenant });
      }
    );
    app.use(errorHandler);
  });

  it('should resolve tenant from slug', async () => {
    const res = await request(app)
      .get('/api/v1/middleware-test/test')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.tenant.slug).toBe('middleware-test');
    expect(res.body.tenant.id).toBe(testTenant.id);
  });

  it('should return 404 for non-existent tenant slug', async () => {
    const res = await request(app)
      .get('/api/v1/nonexistent-tenant/test')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Tenant not found');
  });

  it('should return 403 for suspended tenant', async () => {
    // Temporarily suspend tenant
    await db('tenants').where({ id: testTenant.id }).update({ status: 'suspended' });

    const res = await request(app)
      .get('/api/v1/middleware-test/test')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('Tenant account is suspended');

    // Restore
    await db('tenants').where({ id: testTenant.id }).update({ status: 'active' });
  });

  it('should return 403 for inactive tenant', async () => {
    await db('tenants').where({ id: testTenant.id }).update({ status: 'inactive' });

    const res = await request(app)
      .get('/api/v1/middleware-test/test')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('Tenant account is inactive');

    // Restore
    await db('tenants').where({ id: testTenant.id }).update({ status: 'active' });
  });

  it('should block user from accessing another tenant', async () => {
    // Create another tenant
    const [otherTenant] = await db('tenants')
      .insert({ name: 'Other Tenant', slug: 'other-tenant', status: 'active' })
      .returning('*');

    const res = await request(app)
      .get('/api/v1/other-tenant/test')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('Access denied to this tenant');

    await db('tenants').where({ id: otherTenant.id }).del();
  });

  it('should allow super_admin to access any tenant', async () => {
    const adminToken = jwt.sign(
      { sub: 'admin-id', email: 'admin@test.com', role: 'super_admin', tenantId: null },
      config.JWT_SECRET,
      { expiresIn: '15m' }
    );

    const res = await request(app)
      .get('/api/v1/middleware-test/test')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.tenant.slug).toBe('middleware-test');
  });
});

// --- REQUIRE PERMISSION TESTS ---

describe('requirePermission middleware', () => {
  let app;

  beforeAll(async () => {
    app = express();
    app.use(express.json());

    // Route with permission check
    app.get(
      '/test-permission',
      authenticate,
      requirePermission(db, 'contacts.create'),
      (req, res) => {
        res.json({ allowed: true });
      }
    );
    app.use(errorHandler);
  });

  it('should allow tenant_admin (has all permissions)', async () => {
    const res = await request(app)
      .get('/test-permission')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.allowed).toBe(true);
  });

  it('should allow super_admin', async () => {
    const adminToken = jwt.sign(
      { sub: 'admin-id', email: 'admin@test.com', role: 'super_admin', tenantId: null },
      config.JWT_SECRET,
      { expiresIn: '15m' }
    );

    const res = await request(app)
      .get('/test-permission')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
  });

  it('should deny staff without the required permission', async () => {
    // Create a staff user with no role assignments
    const [staffUser] = await db('users')
      .insert({
        tenant_id: testTenant.id,
        email: 'staff-no-perms@test.com',
        password_hash: 'hash',
        firstname: 'Staff',
        lastname: 'User',
        role: 'staff',
        status: 'active',
      })
      .returning('*');

    const staffToken = jwt.sign(
      { sub: staffUser.id, email: staffUser.email, role: 'staff', tenantId: testTenant.id },
      config.JWT_SECRET,
      { expiresIn: '15m' }
    );

    const res = await request(app)
      .get('/test-permission')
      .set('Authorization', `Bearer ${staffToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('Insufficient permissions');

    await db('users').where({ id: staffUser.id }).del();
  });

  it('should allow staff with the required permission via role', async () => {
    // Create role with the required permission
    const [role] = await db('roles')
      .insert({ tenant_id: testTenant.id, name: 'Contact Manager', is_system: false })
      .returning('*');

    const permission = await db('permissions').where({ key: 'contacts.create' }).first();
    await db('role_permissions').insert({ role_id: role.id, permission_id: permission.id });

    const [staffUser] = await db('users')
      .insert({
        tenant_id: testTenant.id,
        email: 'staff-with-perms@test.com',
        password_hash: 'hash',
        firstname: 'Staff',
        lastname: 'Perm',
        role: 'staff',
        status: 'active',
      })
      .returning('*');

    await db('user_roles').insert({ user_id: staffUser.id, role_id: role.id });

    const staffToken = jwt.sign(
      { sub: staffUser.id, email: staffUser.email, role: 'staff', tenantId: testTenant.id },
      config.JWT_SECRET,
      { expiresIn: '15m' }
    );

    const res = await request(app)
      .get('/test-permission')
      .set('Authorization', `Bearer ${staffToken}`);

    expect(res.status).toBe(200);
    expect(res.body.allowed).toBe(true);

    // Clean up
    await db('user_roles').where({ user_id: staffUser.id }).del();
    await db('users').where({ id: staffUser.id }).del();
    await db('role_permissions').where({ role_id: role.id }).del();
    await db('roles').where({ id: role.id }).del();
  });
});

// --- CHECK PLAN LIMIT TESTS ---

describe('checkPlanLimit middleware', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());

    // Staff members limit check route
    app.post(
      '/api/v1/:tenantSlug/test-limit',
      authenticate,
      resolveTenant(db),
      checkPlanLimit(db, 'staff_members'),
      (req, res) => {
        res.json({ allowed: true, usage: req.planUsage });
      }
    );

    // Unlimited feature
    app.post(
      '/api/v1/:tenantSlug/test-unlimited',
      authenticate,
      resolveTenant(db),
      checkPlanLimit(db, 'conversations'),
      (req, res) => {
        res.json({ allowed: true });
      }
    );

    // Disabled feature
    app.post(
      '/api/v1/:tenantSlug/test-disabled',
      authenticate,
      resolveTenant(db),
      checkPlanLimit(db, 'ai_prompts'),
      (req, res) => {
        res.json({ allowed: true });
      }
    );

    app.use(errorHandler);
  });

  it('should allow when under the limit', async () => {
    const res = await request(app)
      .post('/api/v1/middleware-test/test-limit')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.allowed).toBe(true);
    expect(res.body.usage).toHaveProperty('current');
    expect(res.body.usage).toHaveProperty('limit', 3);
  });

  it('should allow unlimited features (-1)', async () => {
    const res = await request(app)
      .post('/api/v1/middleware-test/test-unlimited')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
  });

  it('should deny disabled features (0)', async () => {
    const res = await request(app)
      .post('/api/v1/middleware-test/test-disabled')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(429);
    expect(res.body.error.message).toContain('Plan limit reached');
  });

  it('should allow super_admin to bypass plan limits', async () => {
    const adminToken = jwt.sign(
      { sub: 'admin-id', email: 'admin@test.com', role: 'super_admin', tenantId: null },
      config.JWT_SECRET,
      { expiresIn: '15m' }
    );

    const res = await request(app)
      .post('/api/v1/middleware-test/test-disabled')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
  });
});
