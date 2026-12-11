import { Controller, Get, Module, Param } from '@nestjs/common';
import request from 'supertest';
import { Types } from 'mongoose';
import { assertOwner } from '../../src/accounts/access';
import { AssignedProvider, CurrentUser, Roles } from '../../src/accounts/decorators/access.decorators';
import { TokenService } from '../../src/accounts/token.service';
import { AuditLogService } from '../../src/audit/audit-log.service';
import { IDLE_MS } from '../../src/accounts/auth.service';
import type { AuthUser } from '../../src/common/auth/auth-user';
import { Public } from '../../src/common/decorators/public.decorator';
import { AccountStatus, ProviderType, Role } from '../../src/common/enums';
import { hashPassword, verifyPassword } from '../../src/common/security/password';
import { createTestApp, TestApp } from '../utils/test-app';

@Controller('account-test')
class AccessProbe {
  @Get('guest') @Public() guest(@CurrentUser() user?: AuthUser) {
    return { id: user?.id ?? null };
  }
  @Get('owner/:id') owner(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    assertOwner(user, id);
    return { ok: true };
  }
  @Get('airline/:id') @Roles(Role.AIRLINE_MODERATOR) @AssignedProvider(ProviderType.AIRLINE) airline() {
    return { ok: true };
  }
  @Get('hotel/:id') @Roles(Role.HOTEL_MODERATOR) @AssignedProvider(ProviderType.HOTEL) hotel() {
    return { ok: true };
  }
}
@Module({ controllers: [AccessProbe] })
class ProbeModule {}

describe('Member 2: accounts, sessions, guards and administration', () => {
  let t: TestApp;
  let passwordHash: string;
  const password = 'Travel2026!';
  const id = () => new Types.ObjectId();
  const users = () => t.connection.collection('users');
  const sessions = () => t.connection.collection('sessions');
  const api = () => request(t.app.getHttpServer());
  const future = () => new Date(Date.now() + 86_400_000 * 3);
  async function account(role: Role = Role.USER, extra: Record<string, unknown> = {}) {
    const _id = id();
    const doc = {
      _id,
      name: 'Test Traveller',
      email: `${_id}@example.com`,
      passwordHash,
      role,
      status: AccountStatus.ACTIVE,
      mustChangePassword: false,
      failedLoginCount: 0,
      lockedUntil: null,
      preferredCurrency: 'USD',
      createdAt: new Date(),
      updatedAt: new Date(),
      ...extra,
    };
    await users().insertOne(doc);
    return doc;
  }
  async function login(user: { email: string }, secret = password) {
    const response = await api().post('/api/auth/login').send({ email: user.email, password: secret }).expect(200);
    return { body: response.body, cookies: response.headers['set-cookie'] as unknown as string[] };
  }
  const cookie = (cookies: string[], name: string) => cookies.find((c) => c.startsWith(`${name}=`))!.split(';')[0];
  beforeAll(async () => {
    passwordHash = await hashPassword(password);
    t = await createTestApp({ imports: [ProbeModule] });
    await Promise.all(Object.values(t.connection.models).map((model) => model.init()));
  });
  afterAll(async () => {
    if (t) await t.close();
  });
  beforeEach(async () => {
    for (const name of [
      'users',
      'sessions',
      'airlines',
      'hotels',
      'flight_bookings',
      'hotel_bookings',
      'audit_logs',
      'notifications',
      'itineraries',
    ])
      await t.connection.collection(name).deleteMany({});
  });

  it('ACC-01 registers a normalized traveller, hashes the password and requires consent', async () => {
    const body = { name: '  Ziad Abdou  ', email: '  ZIAD@example.com ', password, acceptTerms: true };
    const response = await api().post('/api/auth/register').send(body).expect(201);
    expect(response.body).toMatchObject({ name: 'Ziad Abdou', email: 'ziad@example.com', role: 'USER' });
    const saved = await users().findOne({ email: 'ziad@example.com' });
    expect(saved?.termsAcceptedAt).toBeInstanceOf(Date);
    expect(await verifyPassword(password, saved!.passwordHash)).toBe(true);
    expect(response.body.passwordHash).toBeUndefined();
    const duplicate = await api().post('/api/auth/register').send(body).expect(400);
    expect(duplicate.body.details[0].field).toBe('email');
    for (const invalid of [
      { acceptTerms: false },
      { acceptTerms: null },
      { password: 'password' },
      { password: '12345678' },
      { email: 'bad' },
      { name: ' ' },
      { role: 'ADMIN' },
      { password: 'a1' + 'é'.repeat(40) },
    ]) {
      await api()
        .post('/api/auth/register')
        .send({ ...body, email: `${id()}@example.com`, ...invalid })
        .expect(400);
    }
    expect(await users().countDocuments()).toBe(1);
  });
  it('ACC-01 handles concurrent duplicate email registration with field-level errors', async () => {
    const body = { name: 'Ziad', email: 'unique@example.com', password, acceptTerms: true };
    const responses = await Promise.all([
      api().post('/api/auth/register').send(body),
      api()
        .post('/api/auth/register')
        .send({ ...body, email: body.email.toUpperCase() }),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 400]);
    expect(await users().countDocuments()).toBe(1);
  });
  it.each(Object.values(Role))('ACC-04 / ACC-19 authenticates %s using httpOnly cookies only', async (role) => {
    const user = await account(role);
    const result = await login(user);
    expect(result.body.role).toBe(role);
    expect(JSON.stringify(result.body)).not.toMatch(/token|passwordHash|failedLoginCount/i);
    expect(result.cookies).toHaveLength(2);
    for (const c of result.cookies) {
      expect(c).toContain('HttpOnly');
      expect(c).toContain('SameSite=Lax');
      expect(c.split('; ')).toContain('Path=/');
    }
    const session = await sessions().findOne({ userId: user._id });
    expect(session?.refreshTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(cookie(result.cookies, 'refresh_token')).not.toContain(session!.refreshTokenHash);
    await api().get('/api/auth/me').set('Cookie', result.cookies).expect(200);
  });
  it('ACC-04 returns the same generic error for wrong and unknown credentials', async () => {
    const user = await account();
    for (const email of [user.email, 'missing@example.com']) {
      const response = await api().post('/api/auth/login').send({ email, password: 'Wrong123!' }).expect(401);
      expect(response.body.message).toBe('Invalid email or password');
    }
  });
  it('ACC-05 locks after five failures, refuses a correct password while locked, then resets', async () => {
    const user = await account();
    for (let i = 0; i < 5; i++)
      await api()
        .post('/api/auth/login')
        .send({ email: user.email, password: 'Wrong123!' })
        .expect(i === 4 ? 423 : 401);
    const saved = await users().findOne({ _id: user._id });
    expect(saved?.failedLoginCount).toBe(5);
    expect(saved!.lockedUntil.getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
    await api().post('/api/auth/login').send({ email: user.email, password }).expect(423);
    await users().updateOne({ _id: user._id }, { $set: { lockedUntil: new Date(Date.now() - 1) } });
    await login(user);
    expect(await users().findOne({ _id: user._id })).toMatchObject({ failedLoginCount: 0, lockedUntil: null });
  });
  it('ACC-05 counts concurrent failures atomically and begins a fresh window after expiry', async () => {
    const user = await account();
    await Promise.all(
      Array.from({ length: 6 }, () => api().post('/api/auth/login').send({ email: user.email, password: 'Wrong123!' })),
    );
    expect((await users().findOne({ _id: user._id }))?.failedLoginCount).toBe(5);
    await users().updateOne({ _id: user._id }, { $set: { lockedUntil: new Date(Date.now() - 1) } });
    await api().post('/api/auth/login').send({ email: user.email, password: 'Wrong123!' }).expect(401);
    expect((await users().findOne({ _id: user._id }))?.failedLoginCount).toBe(1);
  });
  it('ACC-06 slides inactivity, rotates refresh once, and revokes on logout', async () => {
    const user = await account();
    const first = await login(user);
    await sessions().updateOne(
      { userId: user._id },
      { $set: { expiresAt: new Date(Date.now() + 60_000), lastActivityAt: new Date(Date.now() - 29 * 60_000) } },
    );
    await api().get('/api/auth/me').set('Cookie', first.cookies).expect(200);
    expect((await sessions().findOne({ userId: user._id }))!.expiresAt.getTime() - Date.now()).toBeGreaterThan(
      IDLE_MS - 10_000,
    );
    const refreshed = await api().post('/api/auth/refresh').set('Cookie', first.cookies).expect(200);
    const rotation = refreshed.headers['set-cookie'] as unknown as string[];
    const rotated = rotation.filter((c) => c.split('; ').includes('Path=/'));
    expect(rotated).toHaveLength(2);
    const legacy = rotation.filter((c) => c.split('; ').includes('Path=/api'));
    expect(legacy).toHaveLength(2);
    for (const c of legacy) expect(c).toMatch(/^[^=]+=;.*Expires=Thu, 01 Jan 1970/i);
    await api().post('/api/auth/refresh').set('Cookie', first.cookies).expect(401);
    const logout = await api()
      .post('/api/auth/logout')
      .set('Cookie', [cookie(rotated, 'refresh_token')])
      .expect(200);
    const cleared = logout.headers['set-cookie'] as unknown as string[];
    for (const path of ['Path=/', 'Path=/api']) {
      const atPath = cleared.filter((c) => c.split('; ').includes(path));
      expect(atPath.map((c) => c.split(';')[0]).sort()).toEqual(['access_token=', 'refresh_token=']);
    }
    await api().get('/api/auth/me').set('Cookie', rotated).expect(401);
    await api().post('/api/auth/refresh').set('Cookie', rotated).expect(401);
  });
  it('ACC-06 permits only one simultaneous refresh and rejects idle sessions before TTL cleanup', async () => {
    const user = await account();
    const first = await login(user);
    const responses = await Promise.all([
      api().post('/api/auth/refresh').set('Cookie', first.cookies),
      api().post('/api/auth/refresh').set('Cookie', first.cookies),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 401]);
    const valid = (responses.find((r) => r.status === 200)!.headers['set-cookie'] as unknown as string[])
      .filter((c) => c.split('; ').includes('Path=/'));
    await sessions().updateOne({ userId: user._id }, { $set: { expiresAt: new Date(Date.now() - 1) } });
    await api().get('/api/auth/me').set('Cookie', valid).expect(401);
    await api().post('/api/auth/refresh').set('Cookie', valid).expect(401);
  });
  it('ACC-10 / ACC-19 rejects guest, forged, bearer and test-header authentication; supports optional auth', async () => {
    const user = await account();
    const logged = await login(user);
    await api().get('/api/users/me').expect(401);
    await api()
      .get('/api/users/me')
      .set('x-test-user', JSON.stringify({ id: user._id, role: 'ADMIN' }))
      .expect(401);
    await api()
      .get('/api/users/me')
      .set('Authorization', `Bearer ${cookie(logged.cookies, 'access_token').split('=')[1]}`)
      .expect(401);
    await api().get('/api/users/me').set('Cookie', 'access_token=forged').expect(401);
    await api().get('/api/account-test/guest').expect(200, { id: null });
    await api().get('/api/account-test/guest').set('Cookie', logged.cookies).expect(200, { id: user._id.toString() });
    await api()
      .post('/api/auth/login')
      .set('Origin', 'https://untrusted.example')
      .send({ email: user.email, password })
      .expect(403);
  });
  it('ACC-11 enforces ownership, roles, and the exact moderator provider assignment', async () => {
    const providerId = id();
    const user = await account(Role.AIRLINE_MODERATOR, {
      moderatorAssignment: { providerType: 'AIRLINE', providerId },
    });
    const logged = await login(user);
    await api().get(`/api/account-test/owner/${user._id}`).set('Cookie', logged.cookies).expect(200);
    await api().get(`/api/account-test/owner/${id()}`).set('Cookie', logged.cookies).expect(404);
    await api().get(`/api/account-test/airline/${providerId}`).set('Cookie', logged.cookies).expect(200);
    await api().get(`/api/account-test/airline/${id()}`).set('Cookie', logged.cookies).expect(403);
    await api().get(`/api/account-test/hotel/${providerId}`).set('Cookie', logged.cookies).expect(403);
    await api().get('/api/admin/accounts').set('Cookie', logged.cookies).expect(403);
  });
  it('ACC-08 changes password only with correct current password and revokes all devices', async () => {
    const user = await account();
    const first = await login(user);
    const second = await login(user);
    await api()
      .patch('/api/auth/change-password')
      .set('Cookie', first.cookies)
      .send({ currentPassword: 'Wrong123!', newPassword: 'NewTravel2026!' })
      .expect(401);
    await api()
      .patch('/api/auth/change-password')
      .set('Cookie', first.cookies)
      .send({ currentPassword: password, newPassword: 'weak' })
      .expect(400);
    await api()
      .patch('/api/auth/change-password')
      .set('Cookie', first.cookies)
      .send({ currentPassword: password, newPassword: 'NewTravel2026!' })
      .expect(200);
    await api().get('/api/auth/me').set('Cookie', second.cookies).expect(401);
    await api().post('/api/auth/login').send({ email: user.email, password }).expect(401);
    await login(user, 'NewTravel2026!');
  });
  it('ACC-09 saves a valid profile atomically and rejects private-field changes or invalid/null fields', async () => {
    const user = await account();
    const logged = await login(user);
    const response = await api()
      .patch('/api/users/me')
      .set('Cookie', logged.cookies)
      .send({ name: ' Ziad ', phone: '+201001234567', preferredCurrency: 'EGP' })
      .expect(200);
    expect(response.body).toMatchObject({ name: 'Ziad', phone: '+201001234567', preferredCurrency: 'EGP' });
    for (const fields of [
      { name: 'Changed', phone: 'bad' },
      { name: null },
      { role: 'ADMIN' },
      { email: 'changed@example.com' },
      { phone: null, preferredCurrency: 'XYZ' },
    ])
      await api().patch('/api/users/me').set('Cookie', logged.cookies).send(fields).expect(400);
    expect((await users().findOne({ _id: user._id }))?.name).toBe('Ziad');
    const retained = await api()
      .patch('/api/users/me')
      .set('Cookie', logged.cookies)
      .send({ name: 'Ziad A' })
      .expect(200);
    expect(retained.body.phone).toBe('+201001234567');
    await api().patch('/api/users/me').set('Cookie', logged.cookies).send({ phone: null }).expect(200);
    const cleared = await api().get('/api/users/me').set('Cookie', logged.cookies).expect(200);
    expect(cleared.body).not.toHaveProperty('phone');
    expect(cleared.body).toMatchObject({ name: 'Ziad A', preferredCurrency: 'EGP' });
  });
  it.each(['flight', 'hotel'])('ACC-12 blocks deactivation for an upcoming confirmed %s booking', async (type) => {
    const user = await account();
    const logged = await login(user);
    const collection = t.connection.collection(type === 'flight' ? 'flight_bookings' : 'hotel_bookings');
    await collection.insertOne({
      userId: user._id,
      status: 'CONFIRMED',
      ...(type === 'flight' ? { segments: [{ departureAt: future() }] } : { checkOut: future() }),
    });
    await api().delete('/api/users/me').set('Cookie', logged.cookies).send({ confirm: true }).expect(409);
    await collection.updateMany({}, { $set: { status: 'CANCELLED' } });
    await api().delete('/api/users/me').set('Cookie', logged.cookies).send({ confirm: false }).expect(400);
    await api().delete('/api/users/me').set('Cookie', logged.cookies).send({ confirm: true }).expect(200);
    await api().get('/api/auth/me').set('Cookie', logged.cookies).expect(403);
    const blocked = await api().post('/api/auth/login').send({ email: user.email, password }).expect(403);
    expect(blocked.body.code).toBe('ACCOUNT_DEACTIVATED');
  });
  it('ACC-07a / ACC-13 requires temporary-password changes and audits moderator creation/reset', async () => {
    const admin = await account(Role.ADMIN);
    const adminLogin = await login(admin);
    const providerId = id();
    await t.connection.collection('airlines').insertOne({ _id: providerId, name: 'Demo Airline', isActive: true });
    const body = {
      name: 'Moderator',
      email: 'mod@example.com',
      role: 'AIRLINE_MODERATOR',
      moderatorAssignment: { providerType: 'AIRLINE', providerId: providerId.toString() },
      temporaryPassword: 'Temporary2026!',
    };
    await api()
      .post('/api/admin/moderators')
      .set('Cookie', adminLogin.cookies)
      .send({ ...body, moderatorAssignment: { ...body.moderatorAssignment, providerType: 'HOTEL' } })
      .expect(400);
    await api()
      .post('/api/admin/moderators')
      .set('Cookie', adminLogin.cookies)
      .send({ ...body, role: 'ADMIN' })
      .expect(400);
    const mod = await api().post('/api/admin/moderators').set('Cookie', adminLogin.cookies).send(body).expect(201);
    const logged = await login({ email: body.email }, body.temporaryPassword);
    await api().get('/api/auth/me').set('Cookie', logged.cookies).expect(200);
    for (const route of ['/api/users/me', '/api/countries'])
      await api().get(route).set('Cookie', logged.cookies).expect(403);
    await api().post('/api/auth/refresh').set('Cookie', logged.cookies).expect(403);
    await api()
      .patch('/api/auth/change-password')
      .set('Cookie', logged.cookies)
      .send({ currentPassword: body.temporaryPassword, newPassword: password })
      .expect(200);
    const fresh = await login({ email: body.email });
    await api()
      .post(`/api/admin/users/${mod.body.id}/reset-password`)
      .set('Cookie', adminLogin.cookies)
      .send({ temporaryPassword: 'Reset2026!' })
      .expect(200);
    await api().get('/api/auth/me').set('Cookie', fresh.cookies).expect(401);
    const reset = await login({ email: body.email }, 'Reset2026!');
    expect(reset.body.mustChangePassword).toBe(true);
    await api().post('/api/auth/logout').set('Cookie', reset.cookies).expect(200);
    const actions = await t.connection.collection('audit_logs').find().toArray();
    expect(actions.map((a) => a.action).sort()).toEqual(['MODERATOR_CREATED', 'PASSWORD_RESET_BY_ADMIN']);
    expect(JSON.stringify(actions)).not.toContain('Temporary2026!');
  });
  it('ACC-14 paginates, searches literally, filters and never exposes password/lock fields', async () => {
    const admin = await account(Role.ADMIN);
    const logged = await login(admin);
    for (let i = 0; i < 11; i++) await account(Role.USER, { name: `Ziad ${i}` });
    const response = await api()
      .get('/api/admin/accounts?role=USER&search=ziad')
      .set('Cookie', logged.cookies)
      .expect(200);
    expect(response.body).toMatchObject({ total: 11, limit: 10, totalPages: 2 });
    expect(response.body.items).toHaveLength(10);
    expect(JSON.stringify(response.body)).not.toMatch(/password|lockedUntil|failedLogin/);
    const empty = await api().get('/api/admin/accounts?search=%5B').set('Cookie', logged.cookies).expect(200);
    expect(empty.body.items).toEqual([]);
    await api().get('/api/admin/accounts?limit=51').set('Cookie', logged.cookies).expect(400);
    await api().get('/api/admin/accounts?sort=passwordHash').set('Cookie', logged.cookies).expect(400);
  });
  it('ACC-15 / ACC-16 suspends, revokes sessions, reactivates, audits and notifies without changing bookings', async () => {
    const admin = await account(Role.ADMIN);
    const actor = await login(admin);
    const user = await account();
    const logged = await login(user);
    await t.connection.collection('flight_bookings').insertOne({ userId: user._id, status: 'CONFIRMED' });
    await api().patch(`/api/admin/accounts/${user._id}/suspend`).set('Cookie', actor.cookies).expect(200);
    const denied = await api().get('/api/users/me').set('Cookie', logged.cookies).expect(403);
    expect(denied.body.code).toBe('ACCOUNT_SUSPENDED');
    await api().post('/api/auth/login').send({ email: user.email, password }).expect(403);
    await api().patch(`/api/admin/accounts/${user._id}/reactivate`).set('Cookie', actor.cookies).expect(200);
    await api().get('/api/auth/me').set('Cookie', logged.cookies).expect(401);
    await login(user);
    expect((await t.connection.collection('flight_bookings').findOne())?.status).toBe('CONFIRMED');
    expect(await t.connection.collection('notifications').countDocuments({ userId: user._id })).toBe(2);
    const logs = await api()
      .get('/api/admin/audit-logs?action=ACCOUNT_SUSPENDED')
      .set('Cookie', actor.cookies)
      .expect(200);
    expect(logs.body.total).toBe(1);
    await api().patch(`/api/admin/accounts/${admin._id}/suspend`).set('Cookie', actor.cookies).expect(403);
  });
  it.each(['airline', 'hotel'] as const)(
    'ACC-15 changes %s status through its owner service, audits and notifies',
    async (type) => {
      const admin = await account(Role.ADMIN);
      const actor = await login(admin);
      const providerId = id();
      const providers = t.connection.collection(type === 'airline' ? 'airlines' : 'hotels');
      await providers.insertOne({ _id: providerId, name: 'Provider', isActive: true });
      const moderator = await account(type === 'airline' ? Role.AIRLINE_MODERATOR : Role.HOTEL_MODERATOR, {
        moderatorAssignment: { providerType: type.toUpperCase(), providerId },
      });
      await t.connection.collection('hotel_bookings').insertOne({ hotelId: providerId, status: 'CONFIRMED' });
      await api()
        .patch(`/api/admin/providers/${type}/${providerId}/deactivate`)
        .set('Cookie', actor.cookies)
        .expect(200);
      expect((await providers.findOne({ _id: providerId }))?.isActive).toBe(false);
      await login(moderator);
      expect((await t.connection.collection('hotel_bookings').findOne())?.status).toBe('CONFIRMED');
      await api()
        .patch(`/api/admin/providers/${type}/${providerId}/reactivate`)
        .set('Cookie', actor.cookies)
        .expect(200);
      expect((await providers.findOne({ _id: providerId }))?.isActive).toBe(true);
      expect(await t.connection.collection('notifications').countDocuments({ userId: moderator._id })).toBe(2);
      expect(await t.connection.collection('audit_logs').countDocuments()).toBe(2);
      await api().patch(`/api/admin/providers/${type}/${id()}/deactivate`).set('Cookie', actor.cookies).expect(404);
      await api()
        .patch(`/api/admin/providers/invalid/${providerId}/deactivate`)
        .set('Cookie', actor.cookies)
        .expect(400);
    },
  );
  it('ACC-17 combines both booking types before filtering, sorting and pagination', async () => {
    const admin = await account(Role.ADMIN);
    const actor = await login(admin);
    const traveller = await account();
    const providerId = id();
    await t.connection.collection('airlines').insertOne({ _id: providerId, name: 'Airline' });
    await t.connection.collection('hotels').insertOne({ _id: providerId, name: 'Hotel' });
    const date = future();
    await t.connection
      .collection('flight_bookings')
      .insertOne({
        userId: traveller._id,
        status: 'CONFIRMED',
        reference: 'FLIGHT1',
        firstDepartureAt: date,
        lastArrivalAt: date,
        segments: [{ airlineId: providerId }],
        pricing: { total: 100, currency: 'EGP' },
        createdAt: new Date(),
      });
    await t.connection
      .collection('hotel_bookings')
      .insertOne({
        userId: traveller._id,
        hotelId: providerId,
        status: 'CANCELLED',
        reference: 'HOTEL1',
        checkIn: date,
        checkOut: date,
        total: 50,
        currency: 'EGP',
        createdAt: new Date(),
      });
    const first = await api().get('/api/admin/bookings?limit=1&sort=amount').set('Cookie', actor.cookies).expect(200);
    expect(first.body).toMatchObject({ total: 2, totalPages: 2 });
    expect(first.body.items[0]).toMatchObject({
      type: 'hotel',
      amount: 50,
      user: { name: traveller.name },
      providers: [{ name: 'Hotel' }],
    });
    const second = await api()
      .get('/api/admin/bookings?limit=1&sort=amount&page=2')
      .set('Cookie', actor.cookies)
      .expect(200);
    expect(second.body.items[0].type).toBe('flight');
    const filtered = await api()
      .get(`/api/admin/bookings?type=flight&status=CONFIRMED&from=${new Date().toISOString()}`)
      .set('Cookie', actor.cookies)
      .expect(200);
    expect(filtered.body.total).toBe(1);
    await api().get('/api/admin/bookings?from=2027-01-01&to=2026-01-01').set('Cookie', actor.cookies).expect(400);
    await api().get('/api/admin/bookings?sort=secret').set('Cookie', actor.cookies).expect(400);
  });
  it('ACC-12 hides a deactivated author from public itinerary search without changing moderation flags', async () => {
    const user = await account();
    const logged = await login(user);
    await t.connection
      .collection('countries')
      .updateOne({ _id: 'EG' as never }, { $set: { code: 'EG', name: 'Egypt', currency: 'EGP' } }, { upsert: true });
    const created = await api()
      .post('/api/itineraries')
      .set('Cookie', logged.cookies)
      .send({ title: 'Member 2 visibility regression', countries: ['EG'], startDate: '2027-01-01' })
      .expect(201);
    const itineraryId = created.body._id;
    await api()
      .patch(`/api/itineraries/${itineraryId}`)
      .set('Cookie', logged.cookies)
      .send({ visibility: 'PUBLIC' })
      .expect(200);
    const visible = await api().get('/api/itineraries/public/search').expect(200);
    expect(visible.body.total).toBe(1);
    await api().delete('/api/users/me').set('Cookie', logged.cookies).send({ confirm: true }).expect(200);
    const hidden = await api().get('/api/itineraries/public/search').expect(200);
    expect(hidden.body.total).toBe(0);
    await api().get(`/api/itineraries/public/${itineraryId}`).expect(404);
    expect(
      (await t.connection.collection('itineraries').findOne({ _id: new Types.ObjectId(itineraryId) }))?.isHidden,
    ).toBe(false);
  });
  it('GEN-07 rolls back account/provider mutations if the audit write fails', async () => {
    const admin = await account(Role.ADMIN);
    const actor = await login(admin);
    const user = await account();
    const audit = t.app.get(AuditLogService);
    const spy = jest.spyOn(audit, 'log').mockRejectedValue(new Error('Simulated audit failure'));
    try {
      await api().patch(`/api/admin/accounts/${user._id}/suspend`).set('Cookie', actor.cookies).expect(500);
      expect((await users().findOne({ _id: user._id }))?.status).toBe('ACTIVE');
      expect(await t.connection.collection('notifications').countDocuments()).toBe(0);
      const providerId = id();
      await t.connection.collection('airlines').insertOne({ _id: providerId, name: 'Provider', isActive: true });
      await api()
        .patch(`/api/admin/providers/airline/${providerId}/deactivate`)
        .set('Cookie', actor.cookies)
        .expect(500);
      expect((await t.connection.collection('airlines').findOne({ _id: providerId }))?.isActive).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
  it('documents all 18 operations in Swagger with requirement IDs and response models', async () => {
    const response = await api().get('/api/docs-json').expect(200);
    const operations = Object.values(
      response.body.paths as Record<string, Record<string, { summary: string; responses: object; tags: string[] }>>,
    )
      .flatMap((methods) => Object.values(methods))
      .filter((operation) => operation.tags.some((tag) => tag === 'Accounts' || tag === 'Administration'));
    expect(operations).toHaveLength(18);
    for (const operation of operations) {
      expect(operation.summary).toMatch(/^(ACC-\d+|GEN-07)/);
      expect(operation.responses).toBeDefined();
    }
  });
});
