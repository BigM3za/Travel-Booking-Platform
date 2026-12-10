// Owner: Member 1. GEN-02 (shared app setup): the bare server address and /api lead to Swagger, where the API is
// graded, and pressing Execute with the values Swagger pre-fills never answers 400.
import type { Server } from 'node:http';
import { Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { ProviderType, Role } from '../../src/common/enums';
import { seedReferenceData } from '../../src/seed/reference-data.seed';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Swagger entry points (GEN-02)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    await seedReferenceData(t.connection);
  });

  afterAll(async () => {
    await t.close();
  });

  it.each(['/', '/api', '/api/'])('GET %s redirects to the Swagger UI', async (path) => {
    const res = await t.http.get(path).expect(302);
    expect(res.headers.location).toBe('/api/docs');
  });

  it('keeps idle keep-alive sockets open longer than the Next.js proxy reuses them (no ECONNRESET)', () => {
    const server = t.app.getHttpServer() as Server;
    // Node's client agents (used by the proxy) keep idle sockets for 5 s, the same as Node's server default.
    expect(server.keepAliveTimeout).toBeGreaterThan(5_000);
    expect(server.headersTimeout).toBeGreaterThan(server.keepAliveTimeout);
  });

  it('the Swagger UI, its JSON document and real endpoints are unaffected', async () => {
    await t.http.get('/api/docs/').expect(200);
    const spec = await t.http.get('/api/docs-json').expect(200);
    expect(Object.keys(spec.body.paths).length).toBeGreaterThan(50);
    expect((await t.http.get('/api/nope').expect(404)).body.code).toBe('NOT_FOUND');
  });

  it("every GET endpoint accepts the query values Swagger pre-fills, for every role (no 400 or 5xx)", async () => {
    const spec = (await t.http.get('/api/docs-json').expect(200)).body as {
      paths: Record<string, { get?: { parameters?: { in: string; name: string; example?: unknown; schema?: { example?: unknown } }[] } }>;
    };
    const id = () => new Types.ObjectId().toString();
    const roles: (AuthUser | null)[] = [
      null,
      { id: id(), email: 'u@prefill.test', role: Role.USER },
      { id: id(), email: 'a@prefill.test', role: Role.ADMIN },
      { id: id(), email: 'm@prefill.test', role: Role.AIRLINE_MODERATOR, moderatorAssignment: { providerType: ProviderType.AIRLINE, providerId: id() } },
      { id: id(), email: 'h@prefill.test', role: Role.HOTEL_MODERATOR, moderatorAssignment: { providerType: ProviderType.HOTEL, providerId: id() } },
    ];
    const failures: string[] = [];
    let checked = 0;
    for (const [path, item] of Object.entries(spec.paths)) {
      if (!item.get || path.includes('{')) continue; // path ids need real records; the risk is the pre-filled query
      const query = new URLSearchParams();
      for (const p of item.get.parameters ?? []) {
        const example = p.example ?? p.schema?.example;
        if (p.in === 'query' && example !== undefined) query.set(p.name, String(example));
      }
      const url = query.toString() ? `${path}?${query}` : path;
      for (const user of roles) {
        const req = t.http.get(url);
        const res = await (user ? req.set(...asUser(user)) : req);
        checked++;
        if (res.status === 400 || res.status >= 500) {
          failures.push(`${user?.role ?? 'GUEST'} ${url} -> ${res.status} ${res.body?.message ?? ''}`);
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
    expect(failures).toEqual([]);
  });
});
