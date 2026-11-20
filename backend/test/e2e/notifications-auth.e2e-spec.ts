// GEN-01, ACC-10: the notifications endpoints behind Member 2's real JwtAuthGuard (no fakeAuth),
// exactly as in production. Kept in its own file: one test app per file (test-app.ts loads AppModule once).
import { Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { Role } from '../../src/common/enums';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Notifications (GEN-01) with the real auth guard', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t?.close();
  });

  it('answers 401 to a guest and ignores a forged x-test-user header (ACC-10)', async () => {
    await t.http.get('/api/notifications').expect(401);
    const forged: AuthUser = {
      id: new Types.ObjectId().toString(),
      role: Role.USER,
      email: 'forged@example.com',
    } as AuthUser;
    await t.http
      .get('/api/notifications')
      .set(...asUser(forged))
      .expect(401);
    await t.http.patch(`/api/notifications/${new Types.ObjectId().toString()}/read`).expect(401);
  });
});
