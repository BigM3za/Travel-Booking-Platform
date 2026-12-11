// Owner: Member 1. The final evaluation scripts (docs/evaluation/EVALUATION_DAY.md) on the in-memory replica set,
// never Atlas. Stripe and FXRatesAPI are faked through fetch: payments still go through PaymentsService, the
// webhook's success path (syncPaymentFromStripe), the expiry jobs and the refund calls exactly as in production.
//
// The official datasets have no Luxor yet, so this test adds a clearly fake "luxor"/"LXR" to ITS OWN copy of the
// reference data, only to exercise the rows that need it. The real seed refuses to run without the official rows.
import { getModelToken } from '@nestjs/mongoose';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Model, Types } from 'mongoose';
import { AuthService } from '../../src/accounts/auth.service';
import { BookingStatus, PaymentStatus, RefundStatus } from '../../src/common/enums';
import { FlightBookingsService } from '../../src/flight-bookings/flight-bookings.service';
import { PaymentsService } from '../../src/payments/payments.service';
import { Refund } from '../../src/payments/schemas/refund.schema';
import referenceJson from '../../src/seed/data/reference-data.json';
import { buildReferenceData, ReferenceSource } from '../../src/seed/reference-data.seed';
import { assertEvalDate, assertEvalSettings, assertStripeTestKey, EvalRefusedError, parseArgs, todayInCairo } from '../../src/eval/eval-config';
import { formatCheck, runEvalCheck } from '../../src/eval/eval-check';
import { writeEvalKit } from '../../src/eval/eval-kit';
import { readEvalMeta, reapply } from '../../src/eval/eval-reapply';
import { wipeEvalDatabase } from '../../src/eval/eval-reset';
import { assertSecondCity, EvalSeedError, runEvalSeed } from '../../src/eval/eval-seed';
import { ACCOUNTS, LIVE_ACCOUNTS } from '../../src/eval/seed-list';
import { createTestApp, TestApp } from '../utils/test-app';

const DB = 'travel_booking_test_eval';
const PASSWORD = 'EvalPass2026';

/** The official data plus a TEST-ONLY stand-in for the missing Luxor rows. */
function referenceWithLuxor() {
  const source = JSON.parse(JSON.stringify(referenceJson)) as ReferenceSource;
  (source.cities as unknown as Record<string, string>[]).push({ city_id: 'luxor', name: 'Luxor (test stand-in)', country_code: 'EG' });
  (source.airports as unknown as Record<string, string>[]).push({ iata_code: 'LXR', name: 'Luxor test airport', city_id: 'luxor', country_code: 'EG', time_zone: 'Africa/Cairo' });
  return buildReferenceData(source);
}

/** A fake Stripe (PaymentIntents, cancel, refunds) and FXRatesAPI, answering like the real APIs. */
function fakeApis() {
  const intents = new Map<string, Record<string, unknown>>();
  let counter = 0;
  let rejectCurrency = false;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const spy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (url === 'https://api.stripe.com/v1/payment_intents' && method === 'POST') {
      const body = new URLSearchParams(String(init?.body));
      if (rejectCurrency) return json({ error: { message: `Invalid currency: ${body.get('currency')}. Stripe currently does not support this currency.` } }, 400);
      const declined = body.get('payment_method') === 'pm_card_chargeDeclined';
      const intent = {
        id: `pi_test_${++counter}`,
        status: declined ? 'requires_payment_method' : 'succeeded',
        amount: Number(body.get('amount')),
        amount_received: declined ? 0 : Number(body.get('amount')),
        currency: body.get('currency'),
        metadata: { booking_type: body.get('metadata[booking_type]'), booking_id: body.get('metadata[booking_id]') },
        ...(declined ? { last_payment_error: { message: 'Your card was declined.' } } : {}),
      };
      intents.set(intent.id, intent);
      return declined ? json({ error: { message: 'Your card was declined.', payment_intent: intent } }, 402) : json(intent);
    }
    const intentMatch = url.match(/^https:\/\/api\.stripe\.com\/v1\/payment_intents\/([^/]+)(\/cancel)?$/);
    if (intentMatch) {
      const intent = intents.get(decodeURIComponent(intentMatch[1]));
      if (!intent) return json({ error: { message: 'No such payment_intent' } }, 404);
      if (intentMatch[2]) intent.status = 'canceled';
      return json(intent);
    }
    if (url === 'https://api.stripe.com/v1/refunds' && method === 'POST') return json({ id: `re_test_${++counter}`, status: 'succeeded' });
    if (url.includes('/latest?')) return json({ success: true, base: 'USD', date: new Date().toISOString(), rates: { AED: 3.67, EGP: 48.5, EUR: 0.92, GBP: 0.79, JPY: 150, SAR: 3.75 } });
    throw new Error(`Unexpected fetch in the evaluation test: ${method} ${url}`);
  });
  return { spy, intents, rejectCurrency: (value: boolean) => (rejectCurrency = value) };
}

describe('Final evaluation seed, check, re-apply and reset (Seed List)', () => {
  let t: TestApp;
  let apis: ReturnType<typeof fakeApis>;
  let kitDir: string;
  let repoRoot: string;
  const d = todayInCairo();
  const env = { ...process.env };

  beforeAll(async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_eval_fake_key';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_eval_fake';
    process.env.FXRATES_API_KEY = 'fx_eval_fake';
    t = await createTestApp({ dbName: DB });
    apis = fakeApis();
    kitDir = mkdtempSync(join(tmpdir(), 'eval-kit-'));
    repoRoot = mkdtempSync(join(tmpdir(), 'eval-repo-'));
    mkdirSync(join(repoRoot, 'docs', 'evaluation'), { recursive: true });
    writeFileSync(join(repoRoot, 'docs', 'evaluation', 'next-build-output.txt'), 'build output\n');
  }, 120_000);

  afterAll(async () => {
    apis?.spy.mockRestore();
    await t?.close();
    rmSync(kitDir, { recursive: true, force: true });
    rmSync(repoRoot, { recursive: true, force: true });
    process.env = env;
  });

  describe('refusals', () => {
    const base = { EVAL_MONGODB_DB_NAME: 'travel_booking_eval', MONGODB_DB_NAME: 'travel_booking', STRIPE_SECRET_KEY: 'sk_test_x', EVAL_PASSWORD: PASSWORD };

    it('refuses a database name that does not end in _eval, a missing or wrong --confirm, and the dev database', () => {
      expect(() => assertEvalSettings({ ...base, EVAL_MONGODB_DB_NAME: 'travel_booking' }, 'travel_booking')).toThrow(/must end with "_eval"/);
      expect(() => assertEvalSettings({ ...base, EVAL_MONGODB_DB_NAME: 'travel_booking_eval_copy' }, 'travel_booking_eval_copy')).toThrow(/must end with "_eval"/);
      expect(() => assertEvalSettings(base, undefined)).toThrow(/--confirm=travel_booking_eval/);
      expect(() => assertEvalSettings(base, 'travel_booking')).toThrow(/does not match/);
      expect(() => assertEvalSettings({ ...base, MONGODB_DB_NAME: 'travel_booking_eval' }, 'travel_booking_eval')).toThrow(/must differ from MONGODB_DB_NAME/);
      expect(assertEvalSettings(base, 'travel_booking_eval')).toMatchObject({ dbName: 'travel_booking_eval', uploadDir: 'uploads-eval' });
    });

    it('refuses a Stripe key that is not a test key, a weak password and a date before today', () => {
      expect(() => assertStripeTestKey('sk_live_abc')).toThrow(/not a Stripe test key/);
      expect(() => assertStripeTestKey(undefined)).toThrow(/STRIPE_SECRET_KEY is not set/);
      expect(() => assertEvalSettings({ ...base, STRIPE_SECRET_KEY: 'sk_live_abc' }, 'travel_booking_eval')).toThrow(EvalRefusedError);
      expect(() => assertEvalSettings({ ...base, EVAL_PASSWORD: 'short' }, 'travel_booking_eval')).toThrow(/ACC-01/);
      expect(() => assertEvalDate('2020-01-01')).toThrow(/before today/);
      expect(() => assertEvalDate('2026-02-30')).toThrow(/not a valid/);
      expect(assertEvalDate(d)).toBe(d);
      expect(parseArgs(['--date=2026-12-14', '--confirm', 'x_eval', '--item=hold-f5,u4'])).toMatchObject({ date: '2026-12-14', confirm: 'x_eval', items: ['HOLD-F5', 'U4'] });
    });

    it('stops before writing anything when the official data has no Luxor or LXR, and lists what is missing', async () => {
      expect(() => assertSecondCity(buildReferenceData())).toThrow(/city "luxor"[\s\S]*airport "LXR"/);
      await expect(runEvalSeed(t.app, { d, password: PASSWORD })).rejects.toThrow(/missing what the Seed List needs/);
      expect(await t.connection.collection('users').countDocuments()).toBe(0);
    });

    it('refuses a reset on a database that is not the evaluation database', async () => {
      await expect(wipeEvalDatabase(t.connection, 'travel_booking', t.uploadDir)).rejects.toThrow(/Refusing to reset/);
    });
  });

  describe('a full seed', () => {
    let ids: Record<string, string | string[]>;

    it('creates every Seed ID, real payments included, and the check reports no MISSING row', async () => {
      const result = await runEvalSeed(t.app, { d, password: PASSWORD, reference: referenceWithLuxor() });
      ids = result.ids;
      expect(result.warnings).toEqual([]);
      expect((await reapply(t.app, 'HOLD-F5', { password: PASSWORD })).ok).toBe(true);
      expect((await reapply(t.app, 'U4', { password: PASSWORD })).ok).toBe(true);
      // S1 needs a real U2 session (the evaluator's browser): log in, then backdate it.
      await t.app.get(AuthService).login({ email: ACCOUNTS.find((a) => a.key === 'U2')!.email, password: PASSWORD });
      expect((await reapply(t.app, 'S1', { password: PASSWORD })).ok).toBe(true);
      await writeEvalKit(t.app, kitDir, PASSWORD);

      const rows = await runEvalCheck(t.app, { kitDir, repoRoot });
      if (process.env.EVAL_TEST_PRINT) console.log(formatCheck(rows));
      const missing = rows.filter((r) => r.status === 'MISSING');
      expect(formatCheck(missing)).toBe('');
      expect(rows.map((r) => r.id)).toEqual(expect.arrayContaining(['REF', 'A1', 'U1', 'FB3', 'HB4', 'RV1', 'STR', 'I4', 'P4-P14', 'NOT1', 'LOG1']));
      expect(rows.length).toBeGreaterThanOrEqual(75);

      // Every paid booking is a real (faked-Stripe) PaymentIntent created by PaymentsService, in EGP, equal to the total.
      const payments = await t.connection.collection('payments').find({ status: PaymentStatus.SUCCEEDED }).toArray();
      expect(payments.length).toBeGreaterThanOrEqual(20);
      for (const p of payments) expect(apis.intents.get(p.stripePaymentIntentId)).toMatchObject({ status: 'succeeded', currency: 'egp', amount: Math.round(p.amount * 100) });
      const cancelled = await t.connection.collection('payments').find({ status: PaymentStatus.CANCELLED }).toArray();
      expect(cancelled).toHaveLength(2); // FB7 and HB3
      for (const p of cancelled) expect(apis.intents.get(p.stripePaymentIntentId)?.status).toBe('canceled');
    }, 600_000);

    it('cancelling the fallback bookings on day D refunds 500 (FB3) and 450 (HB4), through Stripe', async () => {
      const u2 = String(ids.U2);
      const flightQuote = await t.app.get(FlightBookingsService).cancelForUser(u2, String(ids.FB3), { confirm: false });
      expect(flightQuote).toMatchObject({ refundAmount: 500, refundPercent: 50 });
      await t.app.get(FlightBookingsService).cancelForUser(u2, String(ids.FB3), { confirm: true, expectedRefundAmount: 500, expectedRefundPercent: 50 });
      const hotelQuote = (await t.app.get(PaymentsService).cancelHotel(u2, String(ids.HB4), { confirm: false })) as { cancellation: { refundAmount: number } };
      expect(hotelQuote.cancellation.refundAmount).toBe(450);
      await t.app.get(PaymentsService).cancelHotel(u2, String(ids.HB4), { confirm: true, expectedRefundAmount: 450, expectedRefundPercent: 50 });

      const refunds = t.app.get<Model<Refund>>(getModelToken(Refund.name));
      expect(await refunds.findOne({ bookingId: new Types.ObjectId(String(ids.FB3)) }).lean()).toMatchObject({ amount: 500, currency: 'EGP', status: RefundStatus.REFUNDED, stripeRefundId: expect.stringMatching(/^re_/) });
      expect(await refunds.findOne({ bookingId: new Types.ObjectId(String(ids.HB4)) }).lean()).toMatchObject({ amount: 450, currency: 'EGP', status: RefundStatus.REFUNDED });
    }, 120_000);

    it('re-apply gives a valid 10-minute hold, a 15-minute lock and a session the next request rejects', async () => {
      const db = t.connection;
      const hold = await reapply(t.app, 'HOLD-F5', { password: PASSWORD });
      const holdId = (await readEvalMeta(t.app)).ids['HOLD-F5'] as string;
      const booking = await db.collection('flight_bookings').findOne({ _id: new Types.ObjectId(holdId) });
      expect(hold.ok).toBe(true);
      expect(booking).toMatchObject({ status: BookingStatus.PENDING_PAYMENT, userId: new Types.ObjectId(String(ids.T12)) });
      expect((booking!.expiresAt as Date).getTime() - Date.now()).toBeGreaterThan(9 * 60_000);
      // Only one live hold on F5 at a time: the previous one was expired and its seat released.
      expect(await db.collection('flight_bookings').countDocuments({ 'segments.flightId': new Types.ObjectId(String(ids.F5)), status: BookingStatus.PENDING_PAYMENT })).toBe(1);

      expect((await reapply(t.app, 'U4', { password: PASSWORD })).ok).toBe(true);
      const u4 = await db.collection('users').findOne({ _id: new Types.ObjectId(String(ids.U4)) });
      expect(u4!.failedLoginCount).toBe(5);
      expect((u4!.lockedUntil as Date).getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
      await expect(t.app.get(AuthService).login({ email: u4!.email, password: PASSWORD })).rejects.toMatchObject({ response: { code: 'ACCOUNT_LOCKED' } });

      // S1: a valid access token, but its session was idle for over 30 minutes: the very next request is refused.
      const auth = t.app.get(AuthService);
      const session = await auth.login({ email: ACCOUNTS.find((a) => a.key === 'U2')!.email, password: PASSWORD });
      await expect(auth.authenticate(session.access)).resolves.toBeTruthy();
      expect((await reapply(t.app, 'S1', { password: PASSWORD })).ok).toBe(true);
      await expect(auth.authenticate(session.access)).rejects.toMatchObject({ response: { code: 'SESSION_EXPIRED' } });
      await expect(auth.refresh(session.refresh)).rejects.toMatchObject({ response: { code: 'SESSION_EXPIRED' } });

      expect((await reapply(t.app, 'FX-STALE', { password: PASSWORD })).ok).toBe(true);
      const rates = await db.collection('exchange_rates').find({}).sort({ fetchedAt: -1 }).limit(1).next();
      expect(Date.now() - (rates!.fetchedAt as Date).getTime()).toBeGreaterThan(23 * 3_600_000);
    }, 120_000);

    it('reset restores the seeded rows and removes what was created live', async () => {
      // Live changes during the evaluation: FB3 and HB4 were cancelled above; NEW-MOD and a live registration are created.
      await t.app.get(AuthService).register({ name: 'Live Traveller', email: LIVE_ACCOUNTS.registrationEmail, password: PASSWORD, acceptTerms: true });
      const before = await t.connection.collection('countries').countDocuments();

      const wiped = await wipeEvalDatabase(t.connection, DB, t.uploadDir);
      expect(wiped.documents).toBeGreaterThan(0);
      expect(await t.connection.collection('users').countDocuments()).toBe(0);
      expect(await t.connection.collection('countries').countDocuments()).toBe(before);

      const again = await runEvalSeed(t.app, { d, password: PASSWORD, reference: referenceWithLuxor() });
      expect(await t.connection.collection('users').countDocuments({ email: LIVE_ACCOUNTS.registrationEmail })).toBe(0);
      expect(await t.connection.collection('flight_bookings').findOne({ _id: new Types.ObjectId(String(again.ids.FB3)) })).toMatchObject({ status: BookingStatus.CONFIRMED });
      expect(await t.connection.collection('hotel_bookings').findOne({ _id: new Types.ObjectId(String(again.ids.HB4)) })).toMatchObject({ status: BookingStatus.CONFIRMED });
      await reapply(t.app, 'HOLD-F5', { password: PASSWORD });
      await reapply(t.app, 'U4', { password: PASSWORD });
      const rows = await runEvalCheck(t.app, { kitDir, repoRoot });
      // S1 needs a fresh browser session after a reset; everything else is back.
      expect(rows.filter((r) => r.status === 'MISSING').map((r) => r.id)).toEqual(['S1']);
    }, 600_000);

    it('stops with a clear message if the Stripe test account rejects EGP', async () => {
      await wipeEvalDatabase(t.connection, DB, t.uploadDir);
      apis.rejectCurrency(true);
      try {
        const run = runEvalSeed(t.app, { d, password: PASSWORD, reference: referenceWithLuxor() });
        await expect(run).rejects.toThrow(EvalSeedError);
        await expect(run).rejects.toThrow(/accepts EGP/);
      } finally {
        apis.rejectCurrency(false);
      }
    }, 600_000);
  });
});
