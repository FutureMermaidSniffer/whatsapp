const request = require('supertest');
const jwt = require('jsonwebtoken');
const createApp = require('../src/app');
const config = require('../src/config');
const { db, migrateUp, seedRun, cleanTables, destroyConnection } = require('./helpers');

let app;

beforeAll(async () => {
  await migrateUp();
  await seedRun();
  app = createApp(db);
});

afterEach(async () => {
  // Clean user-created data between tests but keep seeded data
  await db('refresh_tokens').del();
  await db('user_roles').del();
  await db('role_permissions').del();
  await db('roles').del();
  await db('users').whereNot({ email: 'admin@whatsapp-saas.local' }).del();
  await db('tenants').del();
});

afterAll(async () => {
  await cleanTables();
  await destroyConnection();
});

// Helper to register a test user
async function registerUser(overrides = {}) {
  const userData = {
    email: 'test@example.com',
    password: 'TestPass123',
    firstname: 'John',
    lastname: 'Doe',
    tenantName: 'Test Tenant',
    ...overrides,
  };
  return request(app).post('/auth/register').send(userData);
}

describe('POST /auth/register', () => {
  it('should register a new user and create a tenant', async () => {
    const res = await registerUser();

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('user');
    expect(res.body).toHaveProperty('tenant');
    expect(res.body).toHaveProperty('tokens');
    expect(res.body.user.email).toBe('test@example.com');
    expect(res.body.user.role).toBe('tenant_admin');
    expect(res.body.user).not.toHaveProperty('password_hash');
    expect(res.body.tenant.slug).toBe('test-tenant');
    expect(res.body.tokens.access).toBeTruthy();
    expect(res.body.tokens.refresh).toBeTruthy();
  });

  it('should return 409 for duplicate email', async () => {
    await registerUser();
    const res = await registerUser();

    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('Email is already registered');
  });

  it('should return 400 for missing required fields', async () => {
    const res = await request(app).post('/auth/register').send({});

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Validation failed');
    expect(res.body.error.details).toBeInstanceOf(Array);
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });

  it('should return 400 for weak password', async () => {
    const res = await registerUser({ password: 'weak' });

    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: expect.stringContaining('password') }),
      ])
    );
  });

  it('should return 400 for invalid email', async () => {
    const res = await registerUser({ email: 'not-an-email' });

    expect(res.status).toBe(400);
  });

  it('should store password as bcrypt hash', async () => {
    await registerUser();

    const user = await db('users').where({ email: 'test@example.com' }).first();
    expect(user.password_hash).toBeTruthy();
    expect(user.password_hash).not.toBe('TestPass123');
    expect(user.password_hash).toMatch(/^\$2[aby]?\$/);
  });

  it('should generate unique slug if duplicate name', async () => {
    await registerUser({ email: 'first@test.com' });
    const res = await registerUser({ email: 'second@test.com', tenantName: 'Test Tenant' });

    expect(res.status).toBe(201);
    // Should have a suffixed slug
    expect(res.body.tenant.slug).toMatch(/^test-tenant/);
    expect(res.body.tenant.slug).not.toBe('test-tenant');
  });
});

describe('POST /auth/login', () => {
  beforeEach(async () => {
    await registerUser();
  });

  it('should login with valid credentials', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'test@example.com', password: 'TestPass123' });

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('test@example.com');
    expect(res.body.tenant).toBeTruthy();
    expect(res.body.tokens.access).toBeTruthy();
    expect(res.body.tokens.refresh).toBeTruthy();
  });

  it('should return valid JWT access token', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'test@example.com', password: 'TestPass123' });

    const decoded = jwt.verify(res.body.tokens.access, config.JWT_SECRET);
    expect(decoded).toHaveProperty('sub');
    expect(decoded).toHaveProperty('email', 'test@example.com');
    expect(decoded).toHaveProperty('role', 'tenant_admin');
    expect(decoded).toHaveProperty('tenantId');
  });

  it('should return 401 for wrong password', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'test@example.com', password: 'WrongPass123' });

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid email or password');
  });

  it('should return 401 for non-existent email', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'nonexistent@example.com', password: 'TestPass123' });

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid email or password');
  });

  it('should return 400 for missing fields', async () => {
    const res = await request(app).post('/auth/login').send({});

    expect(res.status).toBe(400);
  });
});

describe('POST /auth/refresh', () => {
  let refreshToken;

  beforeEach(async () => {
    const reg = await registerUser();
    refreshToken = reg.body.tokens.refresh;
  });

  it('should issue new tokens with valid refresh token', async () => {
    const res = await request(app)
      .post('/auth/refresh')
      .send({ refreshToken });

    expect(res.status).toBe(200);
    expect(res.body.tokens.access).toBeTruthy();
    expect(res.body.tokens.refresh).toBeTruthy();
    // New refresh token should be different (rotated)
    expect(res.body.tokens.refresh).not.toBe(refreshToken);
  });

  it('should revoke old refresh token after rotation', async () => {
    await request(app).post('/auth/refresh').send({ refreshToken });

    // Try to use the old token again — should fail
    const res = await request(app).post('/auth/refresh').send({ refreshToken });

    expect(res.status).toBe(401);
  });

  it('should return 401 for invalid refresh token', async () => {
    const res = await request(app)
      .post('/auth/refresh')
      .send({ refreshToken: 'invalid-token' });

    expect(res.status).toBe(401);
  });
});

describe('POST /auth/logout', () => {
  let accessToken;

  beforeEach(async () => {
    const reg = await registerUser();
    accessToken = reg.body.tokens.access;
  });

  it('should logout and revoke all refresh tokens', async () => {
    const res = await request(app)
      .post('/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Logged out successfully');
  });

  it('should return 401 without auth token', async () => {
    const res = await request(app).post('/auth/logout');

    expect(res.status).toBe(401);
  });
});

describe('GET /auth/me', () => {
  let accessToken;

  beforeEach(async () => {
    const reg = await registerUser();
    accessToken = reg.body.tokens.access;
  });

  it('should return current user with tenant', async () => {
    const res = await request(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('test@example.com');
    expect(res.body.tenant).toBeTruthy();
    expect(res.body.tenant.slug).toBe('test-tenant');
    expect(res.body).toHaveProperty('permissions');
    expect(res.body.user).not.toHaveProperty('password_hash');
  });

  it('should return 401 with expired token', async () => {
    // Create a token that's already expired
    const expiredToken = jwt.sign(
      { sub: 'fake-id', email: 'test@example.com', role: 'tenant_admin', tenantId: null },
      config.JWT_SECRET,
      { expiresIn: '0s' }
    );

    const res = await request(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Access token has expired');
  });

  it('should return 401 with invalid token', async () => {
    const res = await request(app)
      .get('/auth/me')
      .set('Authorization', 'Bearer invalid.token.here');

    expect(res.status).toBe(401);
  });

  it('should return 401 without Authorization header', async () => {
    const res = await request(app).get('/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Access token is required');
  });
});

describe('POST /auth/forgot-password', () => {
  beforeEach(async () => {
    await registerUser();
  });

  it('should return success even for non-existent email', async () => {
    const res = await request(app)
      .post('/auth/forgot-password')
      .send({ email: 'nonexistent@example.com' });

    expect(res.status).toBe(200);
    expect(res.body.message).toContain('If the email exists');
  });

  it('should return a reset token for existing user (test mode)', async () => {
    const res = await request(app)
      .post('/auth/forgot-password')
      .send({ email: 'test@example.com' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('resetToken');
  });
});

describe('POST /auth/reset-password', () => {
  let resetToken;

  beforeEach(async () => {
    await registerUser();
    const res = await request(app)
      .post('/auth/forgot-password')
      .send({ email: 'test@example.com' });
    resetToken = res.body.resetToken;
  });

  it('should reset password with valid token', async () => {
    const res = await request(app)
      .post('/auth/reset-password')
      .send({ token: resetToken, newPassword: 'NewPass456' });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Password reset successfully');

    // Should be able to login with new password
    const loginRes = await request(app)
      .post('/auth/login')
      .send({ email: 'test@example.com', password: 'NewPass456' });
    expect(loginRes.status).toBe(200);
  });

  it('should return 401 for invalid reset token', async () => {
    const res = await request(app)
      .post('/auth/reset-password')
      .send({ token: 'invalid-token', newPassword: 'NewPass456' });

    expect(res.status).toBe(401);
  });

  it('should invalidate reset token after use', async () => {
    await request(app)
      .post('/auth/reset-password')
      .send({ token: resetToken, newPassword: 'NewPass456' });

    const res = await request(app)
      .post('/auth/reset-password')
      .send({ token: resetToken, newPassword: 'AnotherPass789' });

    expect(res.status).toBe(401);
  });
});
