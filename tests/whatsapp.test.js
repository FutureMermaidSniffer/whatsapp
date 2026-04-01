/**
 * Tests for Step 7: WhatsApp Account Linking (Whapi.Cloud)
 *
 * Covers: connect (mocked Whapi), status, disconnect, test-message,
 * webhook verification, event processing.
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

const CHANNEL_TOKEN = 'whapi-test-token-abc123xyz';

const mockHealthResponse = {
  status: 'active',
  me: {
    id: 'channel-id-001',
    name: 'Test Business',
    phone: '+15551234567',
  },
};

async function createTenant() {
  const tenant = (
    await db('tenants')
      .insert({ name: 'WA Test Tenant', slug: 'wa-test-tenant', status: 'active' })
      .returning('*')
  )[0];

  const plan = (
    await db('plans')
      .insert({ name: 'WA Plan', slug: 'wa-plan', features: JSON.stringify({ contacts: -1 }) })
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

// ── Connect ───────────────────────────────────────────────────────────────────

describe('WhatsApp Connect (Whapi)', () => {
  test('should connect with a valid Whapi channel token', async () => {
    nock('https://gate.whapi.cloud')
      .get('/health')
      .reply(200, mockHealthResponse);

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: CHANNEL_TOKEN });

    expect(res.status).toBe(201);
    expect(res.body.data.phone_number).toBe('+15551234567');
    expect(res.body.data.display_name).toBe('Test Business');
    expect(res.body.data.channel_id).toBe('channel-id-001');
    expect(res.body.data.channel_token_encrypted).toBeUndefined();
    expect(res.body.data.channel_token).toBeUndefined();
  });

  test('should reject connect when channel is not yet paired (no me)', async () => {
    nock('https://gate.whapi.cloud')
      .get('/health')
      .reply(200, { status: 'loading' });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: CHANNEL_TOKEN });

    expect(res.status).toBe(400);
  });

  test('should reject connect with invalid token (API error)', async () => {
    nock('https://gate.whapi.cloud')
      .get('/health')
      .reply(401, { message: 'Unauthorized' });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: 'bad-token' });

    expect(res.status).toBe(400);
  });

  test('should require channelToken', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({});

    expect(res.status).toBe(400);
  });

  test('should update existing connection (re-connect)', async () => {
    nock('https://gate.whapi.cloud').get('/health').reply(200, mockHealthResponse);
    await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: CHANNEL_TOKEN });

    nock('https://gate.whapi.cloud')
      .get('/health')
      .reply(200, { status: 'active', me: { id: 'channel-id-002', name: 'Updated Business', phone: '+15559876543' } });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: 'new-token-xyz' });

    expect(res.status).toBe(201);
    expect(res.body.data.display_name).toBe('Updated Business');
  });
});

// ── Status ────────────────────────────────────────────────────────────────────

describe('WhatsApp Status', () => {
  test('should return not connected when no account', async () => {
    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/whatsapp/status`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.connected).toBe(false);
  });

  test('should return connected status with live verification', async () => {
    nock('https://gate.whapi.cloud').get('/health').reply(200, mockHealthResponse);
    await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: CHANNEL_TOKEN });

    nock('https://gate.whapi.cloud').get('/health').reply(200, mockHealthResponse);

    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/whatsapp/status`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.connected).toBe(true);
    expect(res.body.data.account.phone_number).toBe('+15551234567');
    expect(res.body.data.account.channel_token).toBeUndefined();
  });

  test('should report error status when Whapi unreachable', async () => {
    nock('https://gate.whapi.cloud').get('/health').reply(200, mockHealthResponse);
    await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: CHANNEL_TOKEN });

    nock('https://gate.whapi.cloud').get('/health').reply(500, { message: 'Server error' });

    const res = await request(app)
      .get(`/api/v1/${tenantSlug}/whatsapp/status`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.connected).toBe(true);
    expect(res.body.data.liveStatus).toBe('error');
  });
});

// ── Disconnect ────────────────────────────────────────────────────────────────

describe('WhatsApp Disconnect', () => {
  test('should disconnect a connected channel', async () => {
    nock('https://gate.whapi.cloud').get('/health').reply(200, mockHealthResponse);
    await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: CHANNEL_TOKEN });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/disconnect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(200);

    const status = await request(app)
      .get(`/api/v1/${tenantSlug}/whatsapp/status`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);
    expect(status.body.data.connected).toBe(false);
  });

  test('should return 404 when disconnecting non-existent account', async () => {
    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/disconnect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    expect(res.status).toBe(404);
  });
});

// ── Test Message ──────────────────────────────────────────────────────────────

describe('WhatsApp Test Message', () => {
  beforeEach(async () => {
    nock('https://gate.whapi.cloud').get('/health').reply(200, mockHealthResponse);
    await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: CHANNEL_TOKEN });
  });

  test('should send a test text message via Whapi', async () => {
    nock('https://gate.whapi.cloud')
      .post('/messages/text')
      .reply(200, { sent: true, message: { id: 'wamid.test123' } });

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/test-message`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+15551234567' });

    expect(res.status).toBe(200);
    expect(res.body.data.messageId).toBe('wamid.test123');
    expect(res.body.data.status).toBe('sent');
  });

  test('should return 404 for test message with no account', async () => {
    await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/disconnect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`);

    const res = await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/test-message`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ phone: '+15551234567' });

    expect(res.status).toBe(404);
  });
});

// ── Webhook Event Reception ───────────────────────────────────────────────────

describe('Webhook Event Reception', () => {
  test('should accept Whapi webhook events and return 200 immediately', async () => {
    const payload = {
      event: { type: 'messages', event: 'post' },
      instanceData: { idInstance: 'channel-id-001' },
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

  test('should log webhook events to webhook_logs when tid provided', async () => {
    nock('https://gate.whapi.cloud').get('/health').reply(200, mockHealthResponse);
    await request(app)
      .post(`/api/v1/${tenantSlug}/whatsapp/connect`)
      .set('Authorization', `Bearer ${tenantAdminToken}`)
      .send({ channelToken: CHANNEL_TOKEN });

    const payload = {
      event: { type: 'messages', event: 'post' },
      messages: [{ id: 'wamid.001', type: 'text', text: { body: 'hi' } }],
    };

    await request(app)
      .post(`/webhooks/whatsapp?tid=${tenantId}`)
      .send(payload);

    await new Promise((r) => setTimeout(r, 150));

    const logs = await db('webhook_logs').where({ tenant_id: tenantId });
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0].event_type).toBe('messages');
  });
});
