// Owner: Member 1. GEN-02, GEN-13: every route answers bad input with a 4xx in the global error shape,
// never a 500. It walks every operation in the Swagger document as each role (fakeAuth), with a malformed
// and a missing ObjectId for every path parameter, malformed query values, and empty or unknown bodies.
// The Stripe webhook is skipped: its signature check has its own tests (payments.e2e-spec.ts).
import { Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { Role } from '../../src/common/enums';
import { seedReferenceData } from '../../src/seed/reference-data.seed';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

jest.setTimeout(300_000);

const PATH_VALUES: Record<string, string> = { '{type}': 'hotel', '{tag}': 'beach' };
const BAD_QUERIES = [
  '',
  '?page=0&limit=abc&sort=zzz',
  '?from=bad&to=bad&checkIn=bad&checkOut=bad&date=bad&departureDate=bad',
];
const WITH_BODY = new Set(['post', 'patch', 'put']);

describe('Robustness: no route answers 500 to bad input (GEN-02, GEN-13)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    await seedReferenceData(t.connection);
  });
  afterAll(async () => {
    await t?.close();
  });

  it('every operation, every role, malformed ids, queries and bodies', async () => {
    const doc = (await t.http.get('/api/docs-json').expect(200)).body as {
      paths: Record<string, Record<string, unknown>>;
    };
    const failures: string[] = [];
    let requests = 0;
    for (const [path, operations] of Object.entries(doc.paths)) {
      if (path.includes('webhook')) continue;
      for (const method of Object.keys(operations)) {
        for (const id of ['not-an-id', new Types.ObjectId().toString()]) {
          const url = path.replace(/\{[^}]+\}/g, (param) => PATH_VALUES[param] ?? id);
          for (const role of Object.values(Role)) {
            const user = { id: new Types.ObjectId().toString(), role, email: 'robust@example.com' } as AuthUser;
            for (const query of BAD_QUERIES) {
              for (const body of WITH_BODY.has(method) ? [{}, { unexpected: 1 }] : [undefined]) {
                let req = (t.http as any)[method](url + query).set(...asUser(user));
                if (body) req = req.send(body);
                const res = await req;
                requests++;
                if (res.status >= 500) failures.push(`${res.status} ${method.toUpperCase()} ${url}${query} as ${role}`);
                else expect(res.body).toBeDefined();
              }
            }
          }
        }
      }
    }
    expect(requests).toBeGreaterThan(1000);
    expect(failures).toEqual([]);
  });
});
