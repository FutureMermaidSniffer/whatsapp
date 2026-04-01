/**
 * Tests for Step 8: Template Management
 *
 * Covers: CRUD, search/filter, pagination, unique-name enforcement,
 * variable definitions, header/footer, status toggling.
 */
const request = require('supertest');
const bcrypt = require('bcryptjs');
const createApp = require('../src/app');
const { db, migrateUp, seedRun, cleanTables, destroyConnection } = require('./helpers');

let app;
let tenantSlug;
let tenantId;
let adminToken;

async function createTenantWithAdmin() {
  const tenant = (
    await db('tenants')
      .insert({ name: 'Tmpl Tenant', slug: 'tmpl-tenant', status: 'active' })
      .returning('*')
  )[0];

  const plan = (
    await db('plans')
      .insert({ name: 'Tmpl Plan', slug: 'tmpl-plan', features: JSON.stringify({}) })
      .returning('id')
  )[0];

  await db('tenant_subscriptions').insert({
    tenant_id: tenant.id,
    plan_id: plan.id,
    status: 'active',
    starts_at: new Date(),
    ends_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });

  const hash = await bcrypt.hash('Password123!', 12);
  await db('users').insert({
    tenant_id: tenant.id,
    email: 'admin@tmpl-tenant.com',
    password_hash: hash,
    role: 'tenant_admin',
    firstname: 'Admin',
    lastname: 'T',
  });

  return tenant;
}

beforeAll(async () => {
  await migrateUp();
  await seedRun();
  app = createApp(db);
});

afterAll(async () => {
  await cleanTables();
  await destroyConnection();
});

beforeEach(async () => {
  await cleanTables();
  await seedRun();

  const tenant = await createTenantWithAdmin();
  tenantId = tenant.id;
  tenantSlug = tenant.slug;

  const res = await request(app)
    .post('/auth/login')
    .send({ email: 'admin@tmpl-tenant.com', password: 'Password123!' });
  adminToken = res.body.tokens.access;
});

// ── Create ────────────────────────────────────────────────────────────────────

describe('POST /templates', () => {
  test('should create a template with body only', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/templates`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Welcome Message', body: 'Hello {{1}}, welcome to our service!' });

    expect(res.status).toBe(201);
    expect(res.body.data.name).toBe('Welcome Message');
    expect(res.body.data.body).toBe('Hello {{1}}, welcome to our service!');
    expect(res.body.data.category).toBe('marketing');
    expect(res.body.data.language).toBe('en');
    expect(res.body.data.status).toBe('active');
    expect(res.body.data.tenant_id).toBe(tenantId);
  });

  test('should create a template with all fields', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/templates`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Promo Template',
        category: 'marketing',
        language: 'pt',
        body: 'Olá {{1}}, aproveite {{2}}% de desconto!',
        variables: [
          { index: 1, name: 'customer_name', example: 'João' },
          { index: 2, name: 'discount', example: '20' },
        ],
        header: { type: 'text', content: 'Oferta Especial' },
        footer: 'Válido até 31/12',
        status: 'active',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.language).toBe('pt');
    expect(res.body.data.variables).toHaveLength(2);
    expect(res.body.data.variables[0].name).toBe('customer_name');
    expect(res.body.data.header.type).toBe('text');
    expect(res.body.data.footer).toBe('Válido até 31/12');
  });

  test('should enforce unique name per tenant', async () => {
    await request(app)
      .post(`/api/v1/${tenantSlug}/templates`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Duplicate', body: 'First body' });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/templates`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Duplicate', body: 'Second body' });

    expect(res.status).toBe(409);
  });

  test('should reject missing required name', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/templates`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ body: 'No name here' });

    expect(res.status).toBe(400);
  });

  test('should reject missing required body', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/templates`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'No Body Template' });

    expect(res.status).toBe(400);
  });

  test('should reject invalid category', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/templates`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Bad Category', body: 'Some text', category: 'invalid_cat' });

    expect(res.status).toBe(400);
  });

  test('should reject unauthenticated request', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/templates`)
      .send({ name: 'Anon', body: 'body' });

    expect(res.status).toBe(401);
  });
});

// ── List ──────────────────────────────────────────────────────────────────────

describe('GET /templates', () => {
  beforeEach(async () => {
    for (const [name, cat] of [
      ['Welcome', 'marketing'],
      ['OTP Code', 'authentication'],
      ['Order Update', 'utility'],
      ['Promo Alert', 'marketing'],
    ]) {
      await request(app)
        .post(`/api/v1/${tenantSlug}/templates`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name, body: `Body for ${name}`, category: cat });
    }
  });

  test('should list all templates with pagination', async () => {
    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/templates`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.data).toHaveLength(4);
    expect(res.body.data.pagination.total).toBe(4);
  });

  test('should filter by category', async () => {
    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/templates?category=marketing`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.data).toHaveLength(2);
    expect(res.body.data.data.every((t) => t.category === 'marketing')).toBe(true);
  });

  test('should search by name', async () => {
    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/templates?search=OTP`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.data).toHaveLength(1);
    expect(res.body.data.data[0].name).toBe('OTP Code');
  });

  test('should paginate results', async () => {
    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/templates?page=1&limit=2`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.data).toHaveLength(2);
    expect(res.body.data.pagination.pages).toBe(2);
  });

  test('should not expose other tenants templates', async () => {
    // Create a second tenant
    const t2 = (
      await db('tenants')
        .insert({ name: 'Other Tenant', slug: 'other-tenant', status: 'active' })
        .returning('*')
    )[0];
    const plan = await db('plans').select('id').first();
    await db('tenant_subscriptions').insert({
      tenant_id: t2.id, plan_id: plan.id, status: 'active',
      starts_at: new Date(), ends_at: new Date(Date.now() + 86400000),
    });
    const hash = await bcrypt.hash('Password123!', 12);
    await db('users').insert({
      tenant_id: t2.id, email: 'admin@other.com', password_hash: hash,
      role: 'tenant_admin', firstname: 'Other', lastname: 'Admin',
    });
    const loginRes = await request(app)
      .post('/auth/login').send({ email: 'admin@other.com', password: 'Password123!' });
    const t2Token = loginRes.body.tokens.access;

    await request(app)
      .post(`/api/v1/other-tenant/templates`)
      .set('Authorization', `Bearer ${t2Token}`)
      .send({ name: 'T2 Template', body: 'Only for T2' });

    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/templates`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.body.data.data.some((t) => t.name === 'T2 Template')).toBe(false);
  });
});

// ── Get One ───────────────────────────────────────────────────────────────────

describe('GET /templates/:id', () => {
  test('should get a template by ID', async () => {
    const createRes = await request(app)
      .post(`/api/v1/${tenantSlug}/templates`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Get Me', body: 'Some body text' });

    const id = createRes.body.data.id;
    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/templates/${id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Get Me');
  });

  test('should return 404 for non-existent template', async () => {
    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/templates/00000000-0000-0000-0000-000000000099`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(404);
  });
});

// ── Update ────────────────────────────────────────────────────────────────────

describe('PUT /templates/:id', () => {
  let templateId;

  beforeEach(async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/templates`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Updateable', body: 'Original body' });
    templateId = res.body.data.id;
  });

  test('should update template body', async () => {
    const res = await request(app)
      .put(`/api/v1/${tenantSlug}/templates/${templateId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ body: 'Updated body text' });

    expect(res.status).toBe(200);
    expect(res.body.data.body).toBe('Updated body text');
    expect(res.body.data.name).toBe('Updateable'); // name unchanged
  });

  test('should deactivate a template', async () => {
    const res = await request(app)
      .put(`/api/v1/${tenantSlug}/templates/${templateId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'inactive' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('inactive');
  });

  test('should prevent renaming to an existing name', async () => {
    await request(app)
      .post(`/api/v1/${tenantSlug}/templates`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Existing Name', body: 'body' });

    const res = await request(app)
      .put(`/api/v1/${tenantSlug}/templates/${templateId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Existing Name' });

    expect(res.status).toBe(409);
  });

  test('should return 404 for non-existent template', async () => {
    const res = await request(app)
      .put(`/api/v1/${tenantSlug}/templates/00000000-0000-0000-0000-000000000099`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ body: 'new body' });

    expect(res.status).toBe(404);
  });
});

// ── Delete ────────────────────────────────────────────────────────────────────

describe('DELETE /templates/:id', () => {
  test('should delete a template', async () => {
    const createRes = await request(app)
      .post(`/api/v1/${tenantSlug}/templates`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Delete Me', body: 'To be deleted' });

    const id = createRes.body.data.id;
    const delRes = await request(app)
      .delete(`/api/v1/${tenantSlug}/templates/${id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(delRes.status).toBe(200);

    const getRes = await request(app)
      .get(`/api/v1/${tenantSlug}/templates/${id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(getRes.status).toBe(404);
  });

  test('should return 404 for non-existent template', async () => {
    const res = await request(app)
      .delete(`/api/v1/${tenantSlug}/templates/00000000-0000-0000-0000-000000000099`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(404);
  });
});
