/**
 * Tests for WhatsApp Account Linking (Whapi.Cloud) — Multi-Number Support
 *
 * Covers: list accounts, connect multiple numbers, status per account,
 * update label, disconnect per account, test-message per account,
 * webhook verification, webhook event routing by account ID,
 * duplicate phone number rejection, plan limit enforcement.
 */
const request = require('supertest');
const nock = require('nock');
const bcrypt = require('bcryptjs');
const createApp = require('../src/app');
const { db, migrateUp, seedRun, cleanTables, destroyConnection } = require('./helpers');

let app;
let tenantSlug;
let tenantId;
let tenantAdminToken;

const CHANNEL_TOKEN_1 = 'whapi-test-token-sales-001';
const CHANNEL_TOKEN_2 = 'whapi-test-token-support-002';

const mockHealthSales = {
  status: 'active',
  me: { id: 'channel-sales-001', name: 'Sales Line', phone: '+15551111111' },
};

const mockHealthSupport = {
  status: 'active',
  me: { id: 'channel-support-002', name: 'Support Line', phone: '+15552222222' },
};

async function createTenant() {
  const tenant = (
    await db('tenants')
      .insert({ name: 'WA Test Tenant', slug: 'wa-test-tenant', status: 'active' })
      .returning('*')
  )[0];

  const plan = (
    await db('plans')
      .insert({
        name: 'WA Plan',
        slug: 'wa-plan',
        features: JSON.stringify({ contacts: -1, whatsapp_numbers: 5 }),
      })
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
    email: 'admin@wa-test.com',
    password_hash: hash,
    role: 'tenant_admin',
    firstname: 'Admin',
    lastname: 'User',
  });

  return tenant;
}

/** Helper: connect a number and return the account object */
async function connectNumber(token, healthMock, label) {
  nock('https://gate.whapi.cloud').get('/health').reply(200, healthMock);
  const res = await request(app)
    .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
    .set('Authorization', `Bearer ${tenantAdminToken}`)
    .send({ channelToken: token, label });
  return res;
}

beforeAll(async () => {
  await migrateUp();
  await seedRun();
  app = createApp(db);
  nock.disableNetConnect();
  nock.enableNetConnect('127.0.0.1');
});

afterAll(async () => {
  nock.enableNetConnect();
  await cleanTables();
  await destroyConnection();
});

beforeEach(async () => {
  await cleanTables();
  await seedRun();
  nock.cleanAll();

  const tenant = await createTenant();
  tenantId = tenant.id;
  tenantSlug = tenant.slug;

  const res = await request(app)
    .post('/auth/login')
    .send({ email: 'admin@wa-test.com', password: 'Password123!' });
  tenantAdminToken = res.body.tokens.access;
});

// ── Webhook Verification ──────────────────────────────────────────────────────

describe('Webhook Verification', () => {
  test('should respond to hub.challenge verification', async () => {
    const res = await request(app)
      .get('/webhooks/whatsapp')
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'test-verify-token',
        'hub.challenge': 'challenge_abc123',
      });

    expect(res.status).toBe(200);
    expect(res.text).toBe('challenge_abc123');
  });

  test('should reject verification with wrong token', async () => {
    const res = await request(app)
      .get('/webhooks/whatsapp')
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'wrong-token',
        'hub.challenge': 'challenge_abc123',
      });

    expect(res.status).toBe(403);
  });
});

// ── List Accounts ─────────────────────────────────────────────────────────────

describe('GET /whatsapp — List accounts', () => {
  test('should return empty list when no accounts connected', async () => {
    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/whatsapp`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });

  test('should list all connected numbers for the tenant', async () => {
    await connectNumber(CHANNEL_TOKEN_1, mockHealthSales, 'Sales');
    await connectNumber(CHANNEL_TOKEN_2, mockHealthSupport, 'Support');

    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/whatsapp`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].label).toBe('Sales');
    expect(res.body.data[1].label).toBe('Support');
    // Encrypted token must not be exposed
    expect(res.body.data[0].channel_token_encrypted).toBeUndefined();
  });
});

// ── Connect ───────────────────────────────────────────────────────────────────

describe('WhatsApp Connect (Multi-Number)', () => {
  test('should connect a first number with a valid Whapi channel token', async () => {
    const res = await connectNumber(CHANNEL_TOKEN_1, mockHealthSales, 'Sales');

    expect(res.status).toBe(201);
    expect(res.body.data.phone_number).toBe('+15551111111');
    expect(res.body.data.display_name).toBe('Sales Line');
    expect(res.body.data.label).toBe('Sales');
    expect(res.body.data.channel_id).toBe('channel-sales-001');
    expect(res.body.data.channel_token_encrypted).toBeUndefined();
    expect(res.body.data.channel_token).toBeUndefined();
  });

  test('should connect a second number for the same tenant', async () => {
    await connectNumber(CHANNEL_TOKEN_1, mockHealthSales, 'Sales');
    const res = await connectNumber(CHANNEL_TOKEN_2, mockHealthSupport, 'Support');

    expect(res.status).toBe(201);
    expect(res.body.data.phone_number).toBe('+15552222222');
    expect(res.body.data.label).toBe('Support');

    // Verify both exist
    const list = await request(app)
      .get(`/api/v1/${tenantSlug}/whatsapp`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);
    expect(list.body.data).toHaveLength(2);
  });

  test('should reject duplicate phone number across tenants', async () => {
    await connectNumber(CHANNEL_TOKEN_1, mockHealthSales, 'Sales');

    // Try to connect the same phone number again
    nock('https://gate.whapi.cloud').get('/health').reply(200, mockHealthSales);
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: 'different-token', label: 'Duplicate' });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('already connected');
  });

  test('should reject connect when channel is not yet paired (no me)', async () => {
    nock('https://gate.whapi.cloud').get('/health').reply(200, { status: 'loading' });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: CHANNEL_TOKEN_1 });

    expect(res.status).toBe(400);
  });

  test('should reject connect with invalid token (API error)', async () => {
    nock('https://gate.whapi.cloud').get('/health').reply(401, { message: 'Unauthorized' });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: 'bad-token-xxxx' });

    expect(res.status).toBe(400);
  });

  test('should require channelToken', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({});

    expect(res.status).toBe(400);
  });

  test('should enforce plan limit for whatsapp_numbers', async () => {
    // Update plan to allow only 1 number
    const sub = await db('tenant_subscriptions').where({ tenant_id: tenantId }).first();
    await db('plans').where({ id: sub.plan_id }).update({
      features: JSON.stringify({ whatsapp_numbers: 1 }),
    });

    // First number succeeds
    await connectNumber(CHANNEL_TOKEN_1, mockHealthSales, 'Sales');

    // Second should be rejected
    nock('https://gate.whapi.cloud').get('/health').reply(200, mockHealthSupport);
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: CHANNEL_TOKEN_2, label: 'Support' });

    expect(res.status).toBe(429);
  });
});

// ── Status ────────────────────────────────────────────────────────────────────

describe('WhatsApp Status (per account)', () => {
  test('should return live status for a specific account', async () => {
    const connectRes = await connectNumber(CHANNEL_TOKEN_1, mockHealthSales, 'Sales');
    const accountId = connectRes.body.data.id;

    nock('https://gate.whapi.cloud').get('/health').reply(200, mockHealthSales);

    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/whatsapp/${accountId}/status`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.connected).toBe(true);
    expect(res.body.data.account.phone_number).toBe('+15551111111');
    expect(res.body.data.account.channel_token).toBeUndefined();
  });

  test('should report error status when Whapi unreachable', async () => {
    const connectRes = await connectNumber(CHANNEL_TOKEN_1, mockHealthSales, 'Sales');
    const accountId = connectRes.body.data.id;

    nock('https://gate.whapi.cloud').get('/health').reply(500, { message: 'Server error' });

    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/whatsapp/${accountId}/status`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.connected).toBe(true);
    expect(res.body.data.liveStatus).toBe('error');
  });

  test('should return 404 for non-existent account ID', async () => {
    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/whatsapp/00000000-0000-0000-0000-000000000099/status`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(404);
  });
});

// ── Update (label) ────────────────────────────────────────────────────────────

describe('PATCH /whatsapp/:accountId — Update label', () => {
  test('should update the label of a connected number', async () => {
    const connectRes = await connectNumber(CHANNEL_TOKEN_1, mockHealthSales, 'Sales');
    const accountId = connectRes.body.data.id;

    const res = await request(app)
      .patch(`/api/v1/${tenantSlug}/whatsapp/${accountId}`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ label: 'Outbound Sales' });

    expect(res.status).toBe(200);
    expect(res.body.data.label).toBe('Outbound Sales');
  });

  test('should return 404 for non-existent account', async () => {
    const res = await request(app)
      .patch(`/api/v1/${tenantSlug}/whatsapp/00000000-0000-0000-0000-000000000099`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ label: 'Nope' });

    expect(res.status).toBe(404);
  });
});

// ── Disconnect ────────────────────────────────────────────────────────────────

describe('WhatsApp Disconnect (per account)', () => {
  test('should disconnect a specific number leaving others intact', async () => {
    const salesRes = await connectNumber(CHANNEL_TOKEN_1, mockHealthSales, 'Sales');
    await connectNumber(CHANNEL_TOKEN_2, mockHealthSupport, 'Support');
    const salesId = salesRes.body.data.id;

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/${salesId}/disconnect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);

    const list = await request(app)
      .get(`/api/v1/${tenantSlug}/whatsapp`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].label).toBe('Support');
  });

  test('should return 404 when disconnecting non-existent account', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/00000000-0000-0000-0000-000000000099/disconnect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(404);
  });
});

// ── Test Message ──────────────────────────────────────────────────────────────

describe('WhatsApp Test Message (per account)', () => {
  let salesAccountId;

  beforeEach(async () => {
    const res = await connectNumber(CHANNEL_TOKEN_1, mockHealthSales, 'Sales');
    salesAccountId = res.body.data.id;
  });

  test('should send a test message via a specific account', async () => {
    nock('https://gate.whapi.cloud')
      .post('/messages/text')
      .reply(200, { sent: true, message: { id: 'wamid.test123' } });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/${salesAccountId}/test-message`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+15559876543' });

    expect(res.status).toBe(200);
    expect(res.body.data.messageId).toBe('wamid.test123');
    expect(res.body.data.status).toBe('sent');
  });

  test('should return 404 for test message with non-existent account', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/00000000-0000-0000-0000-000000000099/test-message`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+15559876543' });

    expect(res.status).toBe(404);
  });
});

// ── Webhook Event Reception ───────────────────────────────────────────────────

describe('Webhook Event Reception (routed by account ID)', () => {
  test('should accept Whapi webhook events and return 200 immediately', async () => {
    const payload = {
      event: { type: 'messages', event: 'post' },
      messages: [
        {
          id: 'wamid.incoming001',
          from: '15559876543@s.whatsapp.net',
          type: 'text',
          text: { body: 'Hello' },
          timestamp: Date.now(),
        },
      ],
    };

    const res = await request(app)
      .post('/webhooks/whatsapp')
      .send(payload);

    expect(res.status).toBe(200);
  });

  test('should log webhook events with resolved account ID', async () => {
    const connectRes = await connectNumber(CHANNEL_TOKEN_1, mockHealthSales, 'Sales');
    const accountId = connectRes.body.data.id;

    const payload = {
      event: { type: 'messages', event: 'post' },
      messages: [{ id: 'wamid.001', type: 'text', text: { body: 'hi' } }],
    };

    await request(app)
      .post(`/webhooks/whatsapp?aid=${accountId}`)
      .send(payload);

    await new Promise((r) => setTimeout(r, 150));

    const logs = await db('webhook_logs').where({ whatsapp_account_id: accountId });
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0].event_type).toBe('messages');
    expect(logs[0].tenant_id).toBe(tenantId);
  });
});
