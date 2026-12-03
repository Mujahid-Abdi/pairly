import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app';

describe('Health and core HTTP endpoints', () => {
  it('GET /api/health returns 200 and service status', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      service: 'pairly-backend',
    });
    expect(typeof response.body.timestamp).toBe('string');
  });

  it('GET /api/docs.json returns OpenAPI specification with /api/health', async () => {
    const response = await request(app).get('/api/docs.json');

    expect(response.status).toBe(200);
    expect(response.body.openapi).toBe('3.0.3');
    expect(response.body.paths).toHaveProperty('/api/health');
  });

  it('returns 404 JSON error from central error handler for unknown routes', async () => {
    const response = await request(app).get('/api/non-existent-route');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      status: 'error',
      message: 'Route not found: GET /api/non-existent-route',
    });
  });
});
