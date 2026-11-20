// Example e2e test: copy this file's shape for your module.
//  - boot the real app on an in-memory replica set (createTestApp)
//  - arrange data directly in the database (here: the official reference data)
//  - call the API with supertest and assert on the status, the envelope and the error shape
import { seedReferenceData } from '../../src/seed/reference-data.seed';
import { createTestApp, TestApp } from '../utils/test-app';

describe('Reference data (GEN-12, A-40) and the shared API conventions', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    await seedReferenceData(t.connection);
  });

  afterAll(async () => {
    await t.close();
  });

  it('GEN-12: lists the 8 official countries in the list envelope, sorted by name', async () => {
    const res = await t.http.get('/api/countries').expect(200);
    expect(res.body).toMatchObject({ page: 1, limit: 10, total: 8, totalPages: 1 });
    expect(res.body.items).toHaveLength(8);
    expect(res.body.items[0]).toEqual({ _id: 'EG', code: 'EG', name: 'Egypt', currency: 'EGP' });
    expect(res.body.items.map((c: { code: string }) => c.code)).toContain('DE');
  });

  it('GEN-05: paginates and sorts with page, limit and sort', async () => {
    const res = await t.http.get('/api/countries?page=2&limit=3&sort=-code').expect(200);
    expect(res.body).toMatchObject({ page: 2, limit: 3, total: 8, totalPages: 3 });
    expect(res.body.items.map((c: { code: string }) => c.code)).toEqual(['GB', 'FR', 'EG']);
  });

  it('A-02: filters cities by country and includes the IANA time zone', async () => {
    const res = await t.http.get('/api/cities?countryCode=EG').expect(200);
    expect(res.body.items).toEqual([
      { _id: 'cairo', cityId: 'cairo', name: 'Cairo', countryCode: 'EG', timezone: 'Africa/Cairo' },
    ]);
  });

  it('A-07: lists the 7 supported currencies', async () => {
    const res = await t.http.get('/api/currencies').expect(200);
    expect(res.body.items.map((c: { code: string }) => c.code)).toEqual(['AED', 'EGP', 'EUR', 'GBP', 'JPY', 'SAR', 'USD']);
  });

  it('A-11: filters attractions by city', async () => {
    const res = await t.http.get('/api/attractions?cityId=paris').expect(200);
    expect(res.body.items).toEqual([{ _id: 'att-5', attractionId: 'att-5', name: 'Louvre Museum', cityId: 'paris' }]);
  });

  it('A-02: includes Frankfurt (added to the official data on 2026-11-03) with its time zone', async () => {
    const res = await t.http.get('/api/cities?countryCode=DE').expect(200);
    expect(res.body.items).toEqual([
      { _id: 'frankfurt', cityId: 'frankfurt', name: 'Frankfurt', countryCode: 'DE', timezone: 'Europe/Berlin' },
    ]);
  });

  it('GEN-04: returns an empty list, not an error, when nothing matches', async () => {
    const res = await t.http.get('/api/cities?countryCode=ZZ').expect(200);
    expect(res.body).toMatchObject({ items: [], total: 0, totalPages: 0 });
  });

  it('GEN-02: answers invalid input with field-level errors in the single error shape', async () => {
    const res = await t.http.get('/api/cities?limit=60&countryCode=egypt').expect(400);
    expect(res.body).toMatchObject({
      statusCode: 400,
      error: 'Bad Request',
      code: 'VALIDATION_FAILED',
      message: 'Validation failed',
      path: '/api/cities?limit=60&countryCode=egypt',
    });
    expect(res.body.details).toEqual(
      expect.arrayContaining([
        { field: 'limit', messages: ['limit must not be greater than 50'] },
        { field: 'countryCode', messages: ['countryCode must be 2 uppercase letters, e.g. EG'] },
      ]),
    );
    expect(typeof res.body.timestamp).toBe('string');
  });

  it('rejects unknown query parameters (forbidNonWhitelisted)', async () => {
    const res = await t.http.get('/api/countries?admin=true').expect(400);
    expect(res.body.details).toEqual([{ field: 'admin', messages: ['property admin should not exist'] }]);
  });

  it('rejects a sort field that is not allowed', async () => {
    const res = await t.http.get('/api/countries?sort=currency').expect(400);
    expect(res.body.code).toBe('INVALID_SORT');
  });

  it('answers unknown routes with 404 in the same shape', async () => {
    const res = await t.http.get('/api/no-such-route').expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, error: 'Not Found', code: 'NOT_FOUND', path: '/api/no-such-route' });
  });

  it('serves the Swagger document with cookie auth and the reference-data paths', async () => {
    const res = await t.http.get('/api/docs-json').expect(200);
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining(['/api/countries', '/api/cities', '/api/currencies', '/api/attractions']),
    );
    expect(res.body.paths['/api/countries'].get.summary).toBe('GEN-12: List countries');
    expect(res.body.components.securitySchemes.cookie).toMatchObject({ type: 'apiKey', in: 'cookie', name: 'access_token' });
  });

  it('sets security headers (helmet) and allows the frontend origin with credentials (CORS)', async () => {
    const res = await t.http.get('/api/countries').set('Origin', 'http://localhost:3001').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3001');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });
});
