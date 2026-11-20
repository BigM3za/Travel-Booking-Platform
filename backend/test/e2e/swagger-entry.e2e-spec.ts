// Owner: Member 1. GEN-02 (shared app setup): the bare server address and /api lead to Swagger, where the API is graded.
import { createTestApp, TestApp } from '../utils/test-app';

describe('Swagger entry points (GEN-02)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  it.each(['/', '/api', '/api/'])('GET %s redirects to the Swagger UI', async (path) => {
    const res = await t.http.get(path).expect(302);
    expect(res.headers.location).toBe('/api/docs');
  });

  it('the Swagger UI, its JSON document and real endpoints are unaffected', async () => {
    await t.http.get('/api/docs/').expect(200);
    const spec = await t.http.get('/api/docs-json').expect(200);
    expect(Object.keys(spec.body.paths).length).toBeGreaterThan(50);
    expect((await t.http.get('/api/nope').expect(404)).body.code).toBe('NOT_FOUND');
  });
});
