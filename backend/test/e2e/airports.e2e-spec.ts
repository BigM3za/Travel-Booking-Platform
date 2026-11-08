// Owner: Member 3. FLT-02: GET /api/airports.
import { seedReferenceData } from '../../src/seed/reference-data.seed';
import { createTestApp, TestApp } from '../utils/test-app';

describe('Airports (FLT-02)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    await seedReferenceData(t.connection);
  });

  afterAll(async () => {
    await t.close();
  });

  it('FLT-02: lists the seeded airports without login, each with its IANA time zone', async () => {
    const res = await t.http.get('/api/airports').expect(200);
    expect(res.body).toMatchObject({ page: 1, limit: 10, total: 8, totalPages: 1 });
    expect(res.body.items).toHaveLength(8);
    for (const a of res.body.items) {
      expect(a).toMatchObject({
        iataCode: expect.stringMatching(/^[A-Z]{3}$/),
        timezone: expect.stringContaining('/'),
      });
    }
    expect(res.body.items.map((a: { iataCode: string }) => a.iataCode)).toContain('CAI');
  });

  it('filters by city and by country', async () => {
    const byCity = await t.http.get('/api/airports?cityId=cairo').expect(200);
    expect(byCity.body.items.length).toBeGreaterThan(0);
    expect(byCity.body.items.every((a: { cityId: string }) => a.cityId === 'cairo')).toBe(true);

    const byCountry = await t.http.get('/api/airports?countryCode=EG').expect(200);
    expect(byCountry.body.items.every((a: { countryCode: string }) => a.countryCode === 'EG')).toBe(true);
  });

  it('GEN-04: returns an empty list, not an error, when nothing matches', async () => {
    const res = await t.http.get('/api/airports?countryCode=ZZ').expect(200);
    expect(res.body).toMatchObject({ items: [], total: 0, totalPages: 0 });
  });

  it('GEN-05: sorts and paginates', async () => {
    const res = await t.http.get('/api/airports?sort=-iataCode&limit=3').expect(200);
    const codes = res.body.items.map((a: { iataCode: string }) => a.iataCode);
    expect(codes).toEqual([...codes].sort().reverse());
    expect(res.body).toMatchObject({ limit: 3, total: 8, totalPages: 3 });
  });

  it('GEN-02: rejects invalid input and a sort field that is not allowed', async () => {
    const bad = await t.http.get('/api/airports?countryCode=egypt').expect(400);
    expect(bad.body.code).toBe('VALIDATION_FAILED');
    const badSort = await t.http.get('/api/airports?sort=timezone').expect(400);
    expect(badSort.body.code).toBe('INVALID_SORT');
  });
});
