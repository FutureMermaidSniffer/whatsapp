const request = require('supertest');
const jwt = require('jsonwebtoken');
const createApp = require('../src/app');
const config = require('../src/config');
const { db, migrateUp, seedRun, cleanTables, destroyConnection } = require('./helpers');

let app;
let adminToken;
let tenantToken;
let testTenant;
let testUser;

beforeAll(async () => {
  await migrateUp();
  await seedRun();
  app = createApp(db);

  // Get super admin
  const admin = await db('users').where({ email: 'admin@whatsapp-saas.local' }).first();
  adminToken = jwt.sign(
    { sub: admin.id, email: admin.email, role: 'super_admin', tenantId: null },
    config.JWT_SECRET,
    { expiresIn: '15m' }
  );

  // Create test tenant + user
  [testTenant] = await db('tenants')
    .insert({ name: 'Plan Test Tenant', slug: 'plan-test', status: 'active' })
    .returning('*');

  [testUser] = await db('users')
    .insert({
      tenant_id: testTenant.id,
      email: 'plan-test@test.com',
      password_hash: 'hash',
      firstname: 'Plan',
      lastname: 'Tester',
      role: 'tenant_admin',
      status: 'active',
    })
    .returning('*');

  tenantToken = jwt.sign(
    { sub: testUser.id, email: testUser.email, role: 'tenant_admin', tenantId: testTenant.id },
    config.JWT_SECRET,
    { expiresIn: '15m' }
  );
});

afterAll(async () => {
  await cleanTables();
  await destroyConnection();
});

// --- PLAN CRUD ---

describe('Admin Plan CRUD', () => {
  let createdPlanId;

  it('should create a plan (admin)', async () => {
    const res = await request(app)
      .post('/admin/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Starter Plan',
        description: 'Basic plan for small teams',
        is_free: false,
        features: {
          contacts: 500,
          campaigns: 10,
          staff_members: 3,
          conversations: -1,
          ai_prompts: 0,
        },
      });

    expect(res.status).toBe(201);
    expect(res.body.data.name).toBe('Starter Plan');
    expect(res.body.data.slug).toBe('starter-plan');
    expect(res.body.data.features.contacts).toBe(500);
    createdPlanId = res.body.data.id;
  });

  it('should list all plans', async () => {
    const res = await request(app)
      .get('/admin/plans')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toBeInstanceOf(Array);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
  });

  it('should get plan by id', async () => {
    const res = await request(app)
      .get(`/admin/plans/${createdPlanId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(createdPlanId);
    expect(res.body.data.name).toBe('Starter Plan');
  });

  it('should update a plan', async () => {
    const res = await request(app)
      .put(`/admin/plans/${createdPlanId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ features: { contacts: 1000, campaigns: 20, staff_members: 5, conversations: -1, ai_prompts: 10 } });

    expect(res.status).toBe(200);
    expect(res.body.data.features.contacts).toBe(1000);
  });

  it('should return 404 for non-existent plan', async () => {
    const fakeId = '00000000-0000-0000-0000-000000000000';
    const res = await request(app)
      .get(`/admin/plans/${fakeId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(404);
  });

  it('should reject non-admin access', async () => {
    const res = await request(app)
      .get('/admin/plans')
      .set('Authorization', `Bearer ${tenantToken}`);

    expect(res.status).toBe(401);
  });

  it('should reject unauthenticated access', async () => {
    const res = await request(app).get('/admin/plans');

    expect(res.status).toBe(401);
  });

  it('should delete a plan without active subscriptions', async () => {
    // Create a disposable plan
    const createRes = await request(app)
      .post('/admin/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Disposable Plan' });

    const res = await request(app)
      .delete(`/admin/plans/${createRes.body.data.id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Plan deleted successfully');
  });
});

// --- SUBSCRIPTION MANAGEMENT ---

describe('Admin Subscription Management', () => {
  let planId;

  beforeAll(async () => {
    // Create a plan for subscriptions
    const [plan] = await db('plans')
      .insert({
        name: 'Pro Plan',
        slug: 'pro-plan',
        features: { contacts: 5000, campaigns: 50, staff_members: 10, conversations: -1 },
        is_active: true,
      })
      .returning('*');
    planId = plan.id;
  });

  it('should assign a plan to a tenant', async () => {
    const res = await request(app)
      .post(`/admin/tenants/${testTenant.id}/subscription`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ planId });

    expect(res.status).toBe(201);
    expect(res.body.data.tenant_id).toBe(testTenant.id);
    expect(res.body.data.plan_id).toBe(planId);
    expect(res.body.data.status).toBe('active');
  });

  it('should get tenant subscription', async () => {
    const res = await request(app)
      .get(`/admin/tenants/${testTenant.id}/subscription`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.subscription).toBeTruthy();
    expect(res.body.data.subscription.plan_name).toBe('Pro Plan');
  });

  it('should list all subscriptions', async () => {
    const res = await request(app)
      .get('/admin/subscriptions')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toBeInstanceOf(Array);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
  });

  it('should update a subscription', async () => {
    const res = await request(app)
      .put(`/admin/tenants/${testTenant.id}/subscription`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: 'Updated by admin' });

    expect(res.status).toBe(200);
    expect(res.body.data.notes).toBe('Updated by admin');
  });

  it('should replace subscription when assigning new plan', async () => {
    const [newPlan] = await db('plans')
      .insert({
        name: 'Enterprise Plan',
        slug: 'enterprise-plan',
        features: { contacts: -1, campaigns: -1, staff_members: -1, conversations: -1 },
        is_active: true,
      })
      .returning('*');

    const res = await request(app)
      .post(`/admin/tenants/${testTenant.id}/subscription`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ planId: newPlan.id });

    expect(res.status).toBe(201);
    expect(res.body.data.plan_id).toBe(newPlan.id);
  });

  it('should prevent deleting a plan with active subscriptions', async () => {
    // The current plan has an active subscription
    const sub = await db('tenant_subscriptions')
      .where({ tenant_id: testTenant.id })
      .whereIn('status', ['active', 'trial'])
      .first();

    const res = await request(app)
      .delete(`/admin/plans/${sub.plan_id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('active subscriptions');
  });

  it('should cancel a subscription', async () => {
    const res = await request(app)
      .delete(`/admin/tenants/${testTenant.id}/subscription`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.message).toContain('cancelled');
  });
});

// --- TENANT-FACING SUBSCRIPTION VIEW ---

describe('Tenant Subscription View', () => {
  beforeAll(async () => {
    // Assign a plan to the test tenant
    const [plan] = await db('plans')
      .insert({
        name: 'Tenant View Plan',
        slug: 'tenant-view-plan',
        features: { contacts: 100, campaigns: 5, staff_members: 2, conversations: -1 },
        is_active: true,
      })
      .returning('*');

    // Clear existing subscriptions
    await db('tenant_subscriptions').where({ tenant_id: testTenant.id }).del();
    
    await db('tenant_subscriptions').insert({
      tenant_id: testTenant.id,
      plan_id: plan.id,
      status: 'active',
      starts_at: new Date(),
    });
  });

  it('should let tenant view own subscription', async () => {
    const res = await request(app)
      .get('/api/v1/plan-test/subscription')
      .set('Authorization', `Bearer ${tenantToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.subscription).toBeTruthy();
    expect(res.body.data.subscription.plan_name).toBe('Tenant View Plan');
    expect(res.body.data.usage).toHaveProperty('contacts');
    expect(res.body.data.usage.contacts).toHaveProperty('current');
    expect(res.body.data.usage.contacts).toHaveProperty('limit', 100);
  });

  it('should deny access to another tenants subscription', async () => {
    const [otherTenant] = await db('tenants')
      .insert({ name: 'Other', slug: 'other-sub-test', status: 'active' })
      .returning('*');

    const res = await request(app)
      .get('/api/v1/other-sub-test/subscription')
      .set('Authorization', `Bearer ${tenantToken}`);

    expect(res.status).toBe(403);

    await db('tenants').where({ id: otherTenant.id }).del();
  });
});
