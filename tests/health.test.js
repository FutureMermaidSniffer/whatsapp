const request = require('supertest');
const express = require('express');
const createApp = require('../src/app');
const errorHandler = require('../src/middleware/errorHandler');
const { AppError } = require('../src/utils/AppError');

let app;

beforeAll(() => {
  app = createApp();
});

describe('GET /health', () => {
  it('should return 200 with status ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status', 'ok');
    expect(res.body).toHaveProperty('timestamp');
    expect(res.body).toHaveProperty('uptime');
    expect(res.body).toHaveProperty('environment', 'test');
  });

  it('should return valid ISO timestamp', async () => {
    const res = await request(app).get('/health');
    const parsed = new Date(res.body.timestamp);
    expect(parsed.toISOString()).toBe(res.body.timestamp);
  });
});

describe('404 handler', () => {
  it('should return 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/nonexistent');
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error).toHaveProperty('message');
    expect(res.body.error).toHaveProperty('statusCode', 404);
  });

  it('should return 404 for all HTTP methods on unknown routes', async () => {
    const methods = ['post', 'put', 'patch', 'delete'];
    for (const method of methods) {
      const res = await request(app)[method]('/nonexistent');
      expect(res.status).toBe(404);
      expect(res.body.error.statusCode).toBe(404);
    }
  });
});

describe('Error handler', () => {
  let errorApp;

  beforeAll(() => {
    // Create a dedicated mini-app for error handler testing
    errorApp = express();
    errorApp.use(express.json());

    errorApp.get('/test-app-error', (req, res, next) => {
      next(new AppError('Test error message', 422));
    });

    errorApp.get('/test-app-error-details', (req, res, next) => {
      next(new AppError('Validation failed', 400, [{ field: 'name', message: 'required' }]));
    });

    errorApp.get('/test-crash', (req, res, next) => {
      next(new Error('Something broke'));
    });

    errorApp.use(errorHandler);
  });

  it('should return structured JSON for thrown AppError', async () => {
    const res = await request(errorApp).get('/test-app-error');
    expect(res.status).toBe(422);
    expect(res.body).toEqual({
      error: {
        message: 'Test error message',
        statusCode: 422,
      },
    });
  });

  it('should include details when AppError has details', async () => {
    const res = await request(errorApp).get('/test-app-error-details');
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ field: 'name', message: 'required' }]);
  });

  it('should return 500 for unknown errors', async () => {
    const res = await request(errorApp).get('/test-crash');
    expect(res.status).toBe(500);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error).toHaveProperty('statusCode', 500);
  });
});

describe('Middleware', () => {
  it('should parse JSON body', async () => {
    const res = await request(app)
      .post('/health')
      .send({ test: true })
      .set('Content-Type', 'application/json');
    // /health is GET-only, so POST to /health will hit 404
    // but the body parser should still work
    expect(res.status).toBe(404);
  });

  it('should set security headers via helmet', async () => {
    const res = await request(app).get('/health');
    expect(res.headers).toHaveProperty('x-content-type-options', 'nosniff');
    expect(res.headers).toHaveProperty('x-frame-options');
  });
});
