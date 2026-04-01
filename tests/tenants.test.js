/**
 * Tests for Step 6: Tenant Management (Admin)
 *
 * Covers: CRUD, search, status change, impersonation, guard against delete with subscription.
 */
const request = require('supertest');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const createApp = require('../src/app');
const { db, migrateUp, migrateDown, seedRun, cleanTables, destroyConnection } = require('./helpers');

let app;
let adminToken;
let adminUserId;

beforeAll(async () => {
  await migrateUp();
  await seedRun();
  app = createApp(db);

  // Login as super admin
  const res = await request(app)
    .post('/auth/login')
    .send({ email: 'admin@whatsapp-saas.local', password: 'Admin@123456' });
  adminToken = res.body.tokens.access;
  const decoded = jwt.decode(adminToken);
  adminUserId = decoded.sub;
});

afterAll(async () => {
  await cleanTables();
  await destroyConnection();
});

beforeEach(async () => {
  // Clean tenant-related data between tests (but keep super admin + permissions)
  await db.raw('TRUNCATE TABLE "tenant_subscriptions" CASCADE');
  await db.raw('TRUNCATE TABLE "audit_logs" CASCADE');
  // Only delete non-super-admin users and their tenants
  await db('users').whereNot({ role: 'super_admin' }).del();
  await db('tenants').del();
  await db('plans').del();
});

describe('Admin Tenant CRUD', () => {
  test('should create a tenant with admin user', async () => {
    const res = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Acme Corp',
        companyName: 'Acme Corporation',
        email: 'admin@acme.com',
        password: 'AcmePass123!',
        firstname: 'John',
        lastname: 'Doe',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.tenant).toBeDefined();
    expect(res.body.data.tenant.name).toBe('Acme Corp');
    expect(res.body.data.tenant.slug).toBe('acme-corporation');
    expect(res.body.data.admin).toBeDefined();
    expect(res.body.data.admin.email).toBe('admin@acme.com');
    expect(res.body.data.admin.role).toBe('tenant_admin');
    expect(res.body.data.admin.password_hash).toBeUndefined();
  });

  test('should create a tenant with a plan assigned', async () => {
    // Create a plan first
    const planRes = await request(app)
      .post('/admin/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Starter Plan',
        features: { contacts: 500, campaigns: 5 },
      });
    const planId = planRes.body.data.id;

    const res = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Plan Tenant',
        email: 'plan@tenant.com',
        password: 'Password123!',
        planId,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.subscription).toBeDefined();
    expect(res.body.data.subscription.plan_id).toBe(planId);
    expect(res.body.data.subscription.status).toBe('active');
  });

  test('should auto-generate unique slug on conflict', async () => {
    await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Test Slug',
        companyName: 'MyCompany',
        email: 'first@test.com',
        password: 'Password123!',
      });

    const res = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Test Slug 2',
        companyName: 'MyCompany',
        email: 'second@test.com',
        password: 'Password123!',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.tenant.slug).toBe('mycompany-1');
  });

  test('should return 409 for duplicate email', async () => {
    await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'First',
        email: 'dup@test.com',
        password: 'Password123!',
      });

    const res = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Second',
        email: 'dup@test.com',
        password: 'Password123!',
      });

    expect(res.status).toBe(409);
  });

  test('should list tenants with pagination', async () => {
    // Create 3 tenants
    for (let i = 1; i <= 3; i++) {
      await request(app)
        .post('/admin/tenants')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `Tenant ${i}`,
          email: `tenant${i}@test.com`,
          password: 'Password123!',
        });
    }

    const res = await request(app)
      .get('/admin/tenants?page=1&limit=2')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.pagination.total).toBe(3);
    expect(res.body.pagination.totalPages).toBe(2);
    expect(res.body.pagination.hasMore).toBe(true);
  });

  test('should search tenants by name', async () => {
    await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Alpha Corp', email: 'alpha@test.com', password: 'Password123!' });

    await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Beta Inc', email: 'beta@test.com', password: 'Password123!' });

    const res = await request(app)
      .get('/admin/tenants?search=alpha')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].name).toBe('Alpha Corp');
  });

  test('should filter tenants by status', async () => {
    await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Active Tenant', email: 'active@test.com', password: 'Password123!' });

    const res2 = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Suspended Tenant', email: 'suspended@test.com', password: 'Password123!' });

    // Suspend the second tenant
    await request(app)
      .patch(`/admin/tenants/${res2.body.data.tenant.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'suspended' });

    const filtered = await request(app)
      .get('/admin/tenants?status=suspended')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].name).toBe('Suspended Tenant');
  });

  test('should get tenant detail with subscription and usage', async () => {
    // Create plan
    const planRes = await request(app)
      .post('/admin/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Pro', features: { contacts: 1000 } });

    // Create tenant with plan
    const createRes = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Detail Tenant',
        email: 'detail@test.com',
        password: 'Password123!',
        planId: planRes.body.data.id,
      });

    const tenantId = createRes.body.data.tenant.id;

    const res = await request(app)
      .get(`/admin/tenants/${tenantId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Detail Tenant');
    expect(res.body.data.subscription).toBeDefined();
    expect(res.body.data.subscription.plan_name).toBe('Pro');
    expect(res.body.data.usage).toBeDefined();
    expect(res.body.data.usage.staff_members).toBeGreaterThanOrEqual(1);
  });

  test('should return 404 for non-existent tenant', async () => {
    const res = await request(app)
      .get('/admin/tenants/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(404);
  });

  test('should update a tenant', async () => {
    const createRes = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Before Update', email: 'update@test.com', password: 'Password123!' });

    const tenantId = createRes.body.data.tenant.id;

    const res = await request(app)
      .put(`/admin/tenants/${tenantId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'After Update', country: 'US', timezone: 'America/New_York' });

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('After Update');
    expect(res.body.data.country).toBe('US');
    expect(res.body.data.timezone).toBe('America/New_York');
  });

  test('should delete a tenant without subscription', async () => {
    const createRes = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Delete Me', email: 'delete@test.com', password: 'Password123!' });

    const tenantId = createRes.body.data.tenant.id;

    const res = await request(app)
      .delete(`/admin/tenants/${tenantId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Tenant deleted successfully');

    // Confirm it's gone
    const getRes = await request(app)
      .get(`/admin/tenants/${tenantId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(getRes.status).toBe(404);
  });

  test('should prevent deleting tenant with active subscription', async () => {
    const planRes = await request(app)
      .post('/admin/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Guard Plan', features: { contacts: 100 } });

    const createRes = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Has Subscription',
        email: 'hassub@test.com',
        password: 'Password123!',
        planId: planRes.body.data.id,
      });

    const tenantId = createRes.body.data.tenant.id;

    const res = await request(app)
      .delete(`/admin/tenants/${tenantId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(409);
  });
});

describe('Tenant Status Management', () => {
  test('should change tenant status to suspended', async () => {
    const createRes = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Suspend Me', email: 'suspend@test.com', password: 'Password123!' });

    const tenantId = createRes.body.data.tenant.id;

    const res = await request(app)
      .patch(`/admin/tenants/${tenantId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'suspended' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('suspended');
  });

  test('should block suspended tenant login', async () => {
    const createRes = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Block Login', email: 'blocked@test.com', password: 'Password123!' });

    const tenantId = createRes.body.data.tenant.id;

    // Suspend
    await request(app)
      .patch(`/admin/tenants/${tenantId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'suspended' });

    // Try to login as that tenant's admin
    const loginRes = await request(app)
      .post('/auth/login')
      .send({ email: 'blocked@test.com', password: 'Password123!' });

    expect(loginRes.status).toBe(401);
  });

  test('should reject invalid status value', async () => {
    const createRes = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Invalid Status', email: 'invalid@test.com', password: 'Password123!' });

    const tenantId = createRes.body.data.tenant.id;

    const res = await request(app)
      .patch(`/admin/tenants/${tenantId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'banana' });

    expect(res.status).toBe(400);
  });
});

describe('Tenant Impersonation', () => {
  test('should impersonate a tenant admin', async () => {
    const createRes = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Impersonate Me', email: 'impersonate@test.com', password: 'Password123!' });

    const tenantId = createRes.body.data.tenant.id;

    const res = await request(app)
      .post(`/admin/tenants/${tenantId}/impersonate`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.tenant.id).toBe(tenantId);
    expect(res.body.data.impersonatedUser).toBeDefined();
    expect(res.body.data.impersonatedUser.email).toBe('impersonate@test.com');

    // Verify the token is valid and represents the tenant admin
    const decoded = jwt.decode(res.body.data.accessToken);
    expect(decoded.tenantId).toBe(tenantId);
    expect(decoded.role).toBe('tenant_admin');
    expect(decoded.impersonatedBy).toBe(adminUserId);
  });

  test('should create an audit log for impersonation', async () => {
    const createRes = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Audit Test', email: 'audit@test.com', password: 'Password123!' });

    const tenantId = createRes.body.data.tenant.id;

    await request(app)
      .post(`/admin/tenants/${tenantId}/impersonate`)
      .set('Authorization', `Bearer ${adminToken}`);

    // Check audit log exists
    const logs = await db('audit_logs').where({ tenant_id: tenantId, action: 'impersonate' });
    expect(logs).toHaveLength(1);
    expect(logs[0].entity_type).toBe('tenant');
    expect(logs[0].user_id).toBe(adminUserId);
  });

  test('should return 404 when impersonating non-existent tenant', async () => {
    const res = await request(app)
      .post('/admin/tenants/00000000-0000-0000-0000-000000000000/impersonate')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(404);
  });

  test('impersonation token should work for /auth/me', async () => {
    const createRes = await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Me Test', email: 'metest@test.com', password: 'Password123!' });

    const tenantId = createRes.body.data.tenant.id;

    const impRes = await request(app)
      .post(`/admin/tenants/${tenantId}/impersonate`)
      .set('Authorization', `Bearer ${adminToken}`);

    const impToken = impRes.body.data.accessToken;

    const meRes = await request(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${impToken}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('metest@test.com');
  });
});

describe('Tenant Access Control', () => {
  test('should reject non-admin access', async () => {
    // Create a tenant and login as tenant_admin
    await request(app)
      .post('/admin/tenants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Non Admin', email: 'nonadmin@test.com', password: 'Password123!' });

    const loginRes = await request(app)
      .post('/auth/login')
      .send({ email: 'nonadmin@test.com', password: 'Password123!' });

    const tenantToken = loginRes.body.tokens.access;

    const res = await request(app)
      .get('/admin/tenants')
      .set('Authorization', `Bearer ${tenantToken}`);

    expect(res.status).toBe(401);
  });

  test('should reject unauthenticated access', async () => {
    const res = await request(app).get('/admin/tenants');
    expect(res.status).toBe(401);
  });
});
