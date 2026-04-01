/**
 * Tests for Step 6: Contact Management
 *
 * Covers: CRUD, plan limit enforcement, CSV import, opt-out,
 * notes, groups, sources, statuses, filtering.
 */
const request = require('supertest');
const bcrypt = require('bcryptjs');
const createApp = require('../src/app');
const { db, migrateUp, seedRun, cleanTables, destroyConnection } = require('./helpers');

let app;
let tenantSlug;
let tenantId;
let tenantAdminToken;
let tenantAdminId;

async function createTenantWithPlan(features = { contacts: -1 }) {
  const planId = (
    await db('plans').insert({ name: 'Test Plan', slug: 'test-plan', features: JSON.stringify(features) }).returning('id')
  )[0].id;

  const tenant = (
    await db('tenants').insert({ name: 'Test Tenant', slug: 'test-tenant', status: 'active' }).returning('*')
  )[0];

  await db('tenant_subscriptions').insert({
    tenant_id: tenant.id,
    plan_id: planId,
    status: 'active',
    starts_at: new Date(),
    ends_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });

  const hash = await bcrypt.hash('Password123!', 12);
  const user = (
    await db('users').insert({
      tenant_id: tenant.id,
      email: 'admin@test-tenant.com',
      password_hash: hash,
      role: 'tenant_admin',
      firstname: 'Admin',
      lastname: 'User',
    }).returning('*')
  )[0];

  return { tenant, user, planId };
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

  const { tenant, user } = await createTenantWithPlan({ contacts: -1 });
  tenantId = tenant.id;
  tenantSlug = tenant.slug;
  tenantAdminId = user.id;

  const res = await request(app)
    .post('/auth/login')
    .send({ email: 'admin@test-tenant.com', password: 'Password123!' });
  tenantAdminToken = res.body.tokens.access;
});

// ── Contact CRUD ──────────────────────────────────────────────────────────────

describe('Contact CRUD', () => {
  test('should create a contact', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+1234567890', firstname: 'John', lastname: 'Doe', type: 'lead' });

    expect(res.status).toBe(201);
    expect(res.body.data.phone).toBe('+1234567890');
    expect(res.body.data.firstname).toBe('John');
    expect(res.body.data.type).toBe('lead');
    expect(res.body.data.tenant_id).toBe(tenantId);
    expect(res.body.data.opted_in).toBe(true);
  });

  test('should not create contact with duplicate phone in same tenant', async () => {
    await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+1234567890' });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+1234567890' });

    expect(res.status).toBe(409);
  });

  test('should list contacts with pagination', async () => {
    // Create 3 contacts
    for (let i = 1; i <= 3; i++) {
      await request(app)
        .post(`/api/v1/${tenantSlug}/contacts`)
        .set('Authorization', `Bearer ${tenantAdminToken}`)
        .send({ phone: `+100000000${i}` });
    }

    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/contacts?page=1&limit=2`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.rows).toHaveLength(2);
    expect(res.body.data.total).toBe(3);
    expect(res.body.data.page).toBe(1);
  });

  test('should filter contacts by type', async () => {
    await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+1000000001', type: 'lead' });

    await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+1000000002', type: 'customer' });

    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/contacts?type=customer`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.rows).toHaveLength(1);
    expect(res.body.data.rows[0].type).toBe('customer');
  });

  test('should get a single contact', async () => {
    const create = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+9876543210', firstname: 'Jane' });

    const id = create.body.data.id;

    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/contacts/${id}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(id);
    expect(res.body.data.firstname).toBe('Jane');
  });

  test('should return 404 for non-existent contact', async () => {
    const fakeId = '00000000-0000-0000-0000-000000000000';
    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/contacts/${fakeId}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(404);
  });

  test('should update a contact', async () => {
    const create = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+5551234567', type: 'lead' });

    const id = create.body.data.id;

    const res = await request(app)
      .put(`/api/v1/${tenantSlug}/contacts/${id}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ type: 'customer', firstname: 'Updated' });

    expect(res.status).toBe(200);
    expect(res.body.data.type).toBe('customer');
    expect(res.body.data.firstname).toBe('Updated');
  });

  test('should delete a contact', async () => {
    const create = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+5550000001' });

    const id = create.body.data.id;

    const del = await request(app)
      .delete(`/api/v1/${tenantSlug}/contacts/${id}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(del.status).toBe(200);

    const get = await request(app)
      .get(`/api/v1/${tenantSlug}/contacts/${id}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(get.status).toBe(404);
  });

  test('should require phone field on create', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ firstname: 'No Phone' });

    expect(res.status).toBe(400);
  });
});

// ── Opt-Out ───────────────────────────────────────────────────────────────────

describe('Contact Opt-Out', () => {
  test('should opt-out a contact', async () => {
    const create = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+9990001111' });

    const id = create.body.data.id;
    expect(create.body.data.opted_in).toBe(true);

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts/${id}/opt-out`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.opted_in).toBe(false);
    expect(res.body.data.opted_out_at).not.toBeNull();
  });
});

// ── Plan Limit ────────────────────────────────────────────────────────────────

describe('Plan Limit Enforcement', () => {
  test('should reject contact creation when plan limit reached', async () => {
    // Recreate with limit of 2 contacts
    await cleanTables();
    await seedRun();
    const { tenant, user } = await createTenantWithPlan({ contacts: 2 });
    tenantId = tenant.id;
    tenantSlug = tenant.slug;

    const loginRes = await request(app)
      .post('/auth/login')
      .send({ email: 'admin@test-tenant.com', password: 'Password123!' });
    const limitedToken = loginRes.body.tokens.access;

    await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${limitedToken}`)
      .send({ phone: '+1111111111' });

    await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${limitedToken}`)
      .send({ phone: '+2222222222' });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${limitedToken}`)
      .send({ phone: '+3333333333' });

    expect(res.status).toBe(429);
  });
});

// ── CSV Import ────────────────────────────────────────────────────────────────

describe('CSV Import', () => {
  test('should import contacts from CSV', async () => {
    const csv = 'phone,firstname,lastname,type\n+1000000001,Alice,Smith,lead\n+1000000002,Bob,Jones,customer';

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts/import`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .attach('file', Buffer.from(csv), { filename: 'contacts.csv', contentType: 'text/csv' });

    expect(res.status).toBe(207);
    expect(res.body.data.created).toBe(2);
    expect(res.body.data.updated).toBe(0);
    expect(res.body.data.errors).toHaveLength(0);
  });

  test('should upsert on re-import (same phone)', async () => {
    const csv = 'phone,firstname\n+1000000001,Alice';
    await request(app)
      .post(`/api/v1/${tenantSlug}/contacts/import`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .attach('file', Buffer.from(csv), { filename: 'c.csv', contentType: 'text/csv' });

    const csv2 = 'phone,firstname\n+1000000001,AliceUpdated';
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts/import`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .attach('file', Buffer.from(csv2), { filename: 'c2.csv', contentType: 'text/csv' });

    expect(res.status).toBe(207);
    expect(res.body.data.created).toBe(0);
    expect(res.body.data.updated).toBe(1);
  });

  test('should reject missing file', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts/import`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(400);
  });
});

// ── Notes ─────────────────────────────────────────────────────────────────────

describe('Contact Notes', () => {
  let contactId;

  beforeEach(async () => {
    const create = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+7770000001' });
    contactId = create.body.data.id;
  });

  test('should create a note on a contact', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts/${contactId}/notes`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ content: 'Called and left voicemail' });

    expect(res.status).toBe(201);
    expect(res.body.data.content).toBe('Called and left voicemail');
    expect(res.body.data.contact_id).toBe(contactId);
  });

  test('should list notes for a contact', async () => {
    await request(app)
      .post(`/api/v1/${tenantSlug}/contacts/${contactId}/notes`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ content: 'Note 1' });

    await request(app)
      .post(`/api/v1/${tenantSlug}/contacts/${contactId}/notes`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ content: 'Note 2' });

    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/contacts/${contactId}/notes`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
  });

  test('should delete a note', async () => {
    const create = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts/${contactId}/notes`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ content: 'To be deleted' });

    const noteId = create.body.data.id;

    const del = await request(app)
      .delete(`/api/v1/${tenantSlug}/contacts/${contactId}/notes/${noteId}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(del.status).toBe(200);

    const list = await request(app)
      .get(`/api/v1/${tenantSlug}/contacts/${contactId}/notes`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);
    expect(list.body.data).toHaveLength(0);
  });
});

// ── Groups ────────────────────────────────────────────────────────────────────

describe('Contact Groups', () => {
  test('should create a group', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/groups`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ name: 'VIP Customers', color: '#FF5733' });

    expect(res.status).toBe(201);
    expect(res.body.data.name).toBe('VIP Customers');
    expect(res.body.data.color).toBe('#FF5733');
  });

  test('should list groups with member count', async () => {
    await request(app)
      .post(`/api/v1/${tenantSlug}/groups`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ name: 'Group A' });

    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/groups`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].member_count).toBe(0);
  });

  test('should add and remove member from group', async () => {
    const groupRes = await request(app)
      .post(`/api/v1/${tenantSlug}/groups`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ name: 'Test Group' });
    const groupId = groupRes.body.data.id;

    const contactRes = await request(app)
      .post(`/api/v1/${tenantSlug}/contacts`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+8880000001' });
    const contactId = contactRes.body.data.id;

    const addRes = await request(app)
      .post(`/api/v1/${tenantSlug}/groups/${groupId}/members`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ contact_id: contactId });
    expect(addRes.status).toBe(201);

    const membersRes = await request(app)
      .get(`/api/v1/${tenantSlug}/groups/${groupId}/members`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);
    expect(membersRes.body.data).toHaveLength(1);

    const removeRes = await request(app)
      .delete(`/api/v1/${tenantSlug}/groups/${groupId}/members/${contactId}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);
    expect(removeRes.status).toBe(200);

    const membersAfter = await request(app)
      .get(`/api/v1/${tenantSlug}/groups/${groupId}/members`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);
    expect(membersAfter.body.data).toHaveLength(0);
  });

  test('should not create duplicate group name in same tenant', async () => {
    await request(app)
      .post(`/api/v1/${tenantSlug}/groups`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ name: 'Unique Group' });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/groups`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ name: 'Unique Group' });

    expect(res.status).toBe(409);
  });

  test('should delete a group', async () => {
    const create = await request(app)
      .post(`/api/v1/${tenantSlug}/groups`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ name: 'Temp Group' });
    const groupId = create.body.data.id;

    const del = await request(app)
      .delete(`/api/v1/${tenantSlug}/groups/${groupId}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(del.status).toBe(200);

    const get = await request(app)
      .get(`/api/v1/${tenantSlug}/groups/${groupId}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);
    expect(get.status).toBe(404);
  });
});

// ── Sources ───────────────────────────────────────────────────────────────────

describe('Contact Sources', () => {
  test('should create, list, update, and delete a source', async () => {
    const create = await request(app)
      .post(`/api/v1/${tenantSlug}/sources`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ name: 'Website', description: 'From the website form' });

    expect(create.status).toBe(201);
    expect(create.body.data.name).toBe('Website');
    const id = create.body.data.id;

    const list = await request(app)
      .get(`/api/v1/${tenantSlug}/sources`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);
    expect(list.body.data).toHaveLength(1);

    const update = await request(app)
      .put(`/api/v1/${tenantSlug}/sources/${id}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ name: 'Website Form' });
    expect(update.body.data.name).toBe('Website Form');

    const del = await request(app)
      .delete(`/api/v1/${tenantSlug}/sources/${id}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);
    expect(del.status).toBe(200);

    const listAfter = await request(app)
      .get(`/api/v1/${tenantSlug}/sources`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);
    expect(listAfter.body.data).toHaveLength(0);
  });

  test('should not create duplicate source name', async () => {
    await request(app)
      .post(`/api/v1/${tenantSlug}/sources`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ name: 'Referral' });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/sources`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ name: 'Referral' });

    expect(res.status).toBe(409);
  });
});

// ── Statuses ──────────────────────────────────────────────────────────────────

describe('Contact Statuses', () => {
  test('should create, list, update, and delete a status', async () => {
    const create = await request(app)
      .post(`/api/v1/${tenantSlug}/statuses`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ name: 'Hot Lead', color: '#FF0000', sort_order: 1 });

    expect(create.status).toBe(201);
    expect(create.body.data.name).toBe('Hot Lead');
    const id = create.body.data.id;

    const list = await request(app)
      .get(`/api/v1/${tenantSlug}/statuses`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);
    expect(list.body.data).toHaveLength(1);

    const update = await request(app)
      .put(`/api/v1/${tenantSlug}/statuses/${id}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ color: '#00FF00' });
    expect(update.body.data.color).toBe('#00FF00');

    const del = await request(app)
      .delete(`/api/v1/${tenantSlug}/statuses/${id}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);
    expect(del.status).toBe(200);
  });

  test('should not create duplicate status name', async () => {
    await request(app)
      .post(`/api/v1/${tenantSlug}/statuses`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ name: 'Active' });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/statuses`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ name: 'Active' });

    expect(res.status).toBe(409);
  });
});
