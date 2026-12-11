// Owner: Member 1. Verifies every Seed List row in the evaluation database and prints Seed ID | status | details,
// to fill the pack's "Ready?" column. Status: OK, MISSING, or MANUAL for rows that are not database data (the
// FX failure demo, rendering choices, bonuses): their details say what to prepare.
// It only reads, except the refund previews of FB3 and HB4, which use the cancel endpoints' read-only preview.
import { INestApplicationContext } from '@nestjs/common';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Types } from 'mongoose';
import { PLATFORM_CURRENCY } from '../common/constants';
import { AccountStatus, BookingStatus, FlightStatus, PaymentStatus, PostStatus, ProviderType, ReportStatus, RoomNightKind, Visibility } from '../common/enums';
import { dateOnlyToUtc, utcToLocal } from '../common/time';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { EvalCalendar } from './eval-config';
import { readEvalMeta } from './eval-reapply';
import { evalServices } from './eval-seed';
import { describeSubstitution } from './eval-plan';
import { ACCOUNTS, AIRLINES, HOTELS, LIVE_ACCOUNTS, LIVE_PROVIDERS, MAIN_CITY, R5_BLOCK, ROOM_AVAILABILITY, SECOND_CITY } from './seed-list';

export type CheckStatus = 'OK' | 'MISSING' | 'MANUAL';
export interface CheckRow {
  id: string;
  status: CheckStatus;
  details: string;
}

export interface CheckOptions {
  /** Read every PaymentIntent back from Stripe (needs network and the test key). */
  stripe?: boolean;
  stripeSecretKey?: string;
  /** eval-kit/ folder, for IMG and the kit. */
  kitDir?: string;
  /** Repository root, for BUILD. */
  repoRoot?: string;
  /** --second-city: the city the data is expected to use (default luxor, A-72). */
  secondCity?: string;
  now?: Date;
}

type Doc = Record<string, any>;
const oid = (id: unknown) => new Types.ObjectId(String(id));

export async function runEvalCheck(app: INestApplicationContext, options: CheckOptions = {}): Promise<CheckRow[]> {
  const s = evalServices(app);
  const db = s.connection;
  const now = options.now ?? new Date();
  const rows: CheckRow[] = [];
  let meta: Awaited<ReturnType<typeof readEvalMeta>>;
  try {
    meta = await readEvalMeta(app);
  } catch (error) {
    return [{ id: 'SEED', status: 'MISSING', details: error instanceof Error ? error.message : String(error) }];
  }
  const { ids, plan } = meta;
  const second = plan.secondCity;
  const FLIGHTS = plan.flights;
  const EMPTY_SEARCH = plan.empty;
  const cal = new EvalCalendar(meta.d, now);
  const col = (name: string) => db.collection(name);
  const one = (name: string, filter: Doc) => col(name).findOne(filter) as Promise<Doc | null>;
  const count = (name: string, filter: Doc) => col(name).countDocuments(filter);
  const byId = (name: string, key: string) => one(name, { _id: oid(ids[key]) });

  /** Runs one check: `test` returns problems (empty = OK) and the details to print. */
  const check = async (id: string, test: () => Promise<{ problems: string[]; details?: string }>) => {
    try {
      const { problems, details } = await test();
      rows.push({ id, status: problems.length ? 'MISSING' : 'OK', details: problems.length ? problems.join('; ') : details ?? '' });
    } catch (error) {
      rows.push({ id, status: 'MISSING', details: `check failed: ${error instanceof Error ? error.message : String(error)}` });
    }
  };
  const manual = (id: string, details: string) => rows.push({ id, status: 'MANUAL', details });
  const need = (problems: string[], ok: unknown, message: string) => {
    if (!ok) problems.push(message);
  };

  const user = async (key: string) => byId('users', key);
  const freeSeats = (cabin: Doc) => cabin.seatsTotal - cabin.seatsBooked - cabin.seatsHeld;
  const economy = (flight: Doc) => flight.cabins.find((c: Doc) => c.cabinClass === 'ECONOMY');
  const successfulPayment = (bookingKey: string) => one('payments', { bookingId: oid(ids[bookingKey]), status: PaymentStatus.SUCCEEDED, stripePaymentIntentId: /^pi_/ });
  /** Nights [from, toExclusive) of a room that are held, booked or blocked. */
  const takenNights = (roomKey: string, from: number, toExclusive: number) =>
    count('room_nights', { roomId: oid(ids[roomKey]), date: { $gte: dateOnlyToUtc(cal.day(from)), $lt: dateOnlyToUtc(cal.day(toExclusive)) } });
  const ownedCounts = async (key: string) => {
    const userId = oid(ids[key]);
    return {
      itineraries: await count('itineraries', { ownerId: userId }),
      posts: await count('posts', { authorId: userId }),
      flights: await count('flight_bookings', { userId }),
      hotels: await count('hotel_bookings', { userId }),
    };
  };

  // ------------------------------------------------------------------------------- the second city (A-72)
  await check('SECOND-CITY', async () => {
    const expected = (options.secondCity ?? SECOND_CITY.cityId).toLowerCase();
    return {
      problems: second.cityId === expected ? [] : [`the data was seeded with --second-city=${second.cityId}; run the check with --second-city=${second.cityId} (or reset with --second-city=${expected})`],
      details: describeSubstitution(plan),
    };
  });

  // ----------------------------------------------------------------------------------------- reference
  await check('REF', async () => {
    const p: string[] = [];
    for (const [name, min] of [['countries', 8], ['cities', 8], ['airports', 8], ['attractions', 8], ['currencies', 7]] as const) {
      need(p, (await count(name, {})) >= min, `${name}: fewer than ${min} official rows`);
    }
    need(p, await one('cities', { _id: second.cityId }), `official city "${second.cityId}" missing`);
    const airport = await one('airports', { _id: second.airport });
    need(p, airport?.timezone && airport.cityId === second.cityId, `official airport "${second.airport}" (with its time zone) missing`);
    return { problems: p, details: `official ids; second city ${second.cityId} (${second.airport}, ${airport?.timezone})` };
  });
  await check('CFG', async () => {
    const p: string[] = [];
    need(p, PLATFORM_CURRENCY === 'EGP', `platform currency is ${PLATFORM_CURRENCY}`);
    need(p, process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_'), 'STRIPE_SECRET_KEY is not a test key');
    need(p, process.env.STRIPE_WEBHOOK_SECRET, 'STRIPE_WEBHOOK_SECRET not set (copy it from your stripe listen)');
    need(p, process.env.FXRATES_API_KEY, 'FXRATES_API_KEY not set');
    return { problems: p, details: 'EGP; Stripe test key, webhook secret and FX key set in backend/.env. Keep `stripe listen` running.' };
  });

  // ------------------------------------------------------------------------------------------ accounts
  await check('A1', async () => {
    const a = await user('A1');
    return { problems: a?.role === 'ADMIN' && a.status === AccountStatus.ACTIVE ? [] : ['seeded admin missing'], details: a?.email };
  });
  await check('U1', async () => {
    const p: string[] = [];
    const u = await user('U1');
    need(p, u?.status === AccountStatus.ACTIVE && u.preferredCurrency === 'EGP', 'not active with preferred currency EGP');
    const c = await ownedCounts('U1');
    need(p, c.itineraries === 5 && c.posts === 2 && c.flights === 3 && c.hotels === 3, `owns ${JSON.stringify(c)} (expected 5 itineraries, 2 posts, 3 flight and 3 hotel bookings)`);
    const fb1 = await byId('flight_bookings', 'FB1');
    const hb2 = await byId('hotel_bookings', 'HB2');
    need(p, fb1?.status === BookingStatus.CONFIRMED && hb2?.status === BookingStatus.CONFIRMED, 'FB1 or HB2 is no longer Confirmed');
    return { problems: p, details: `${u?.email}: I1-I5, P1, P2, FB1, FB2, FB6, HB1, HB2, HB6; FB1 and HB2 Confirmed` };
  });
  await check('U2', async () => {
    const p: string[] = [];
    const u = await user('U2');
    need(p, u?.status === AccountStatus.ACTIVE, 'not active');
    const c = await ownedCounts('U2');
    need(p, c.itineraries === 2 && c.posts === 1 && c.flights === 3 && c.hotels === 2, `owns ${JSON.stringify(c)} (expected 2 itineraries, 1 post, 3 flight and 2 hotel bookings)`);
    return { problems: p, details: `${u?.email}: P3, I3c, I7, FB3, FB5, FB7, HB4, HB5` };
  });
  await check('U3', async () => {
    const u = await user('U3');
    return { problems: u?.status === AccountStatus.SUSPENDED ? [] : ['not suspended'], details: `${u?.email} suspended` };
  });
  await check('U4', async () => {
    const u = await user('U4');
    const locked = u?.lockedUntil && new Date(u.lockedUntil).getTime() > now.getTime();
    return {
      problems: locked ? [] : ['lock expired or missing: run re-apply --item=U4 right before the slot'],
      details: `${u?.email}: ${u?.failedLoginCount} failed logins, locked until ${locked ? new Date(u!.lockedUntil).toISOString() : '-'}`,
    };
  });
  await check('U5', async () => {
    const p: string[] = [];
    const u = await user('U5');
    const userId = oid(ids.U5);
    need(p, u?.status === AccountStatus.ACTIVE, 'not active');
    need(p, (await count('flight_bookings', { userId, status: BookingStatus.CONFIRMED })) + (await count('hotel_bookings', { userId, status: BookingStatus.CONFIRMED })) === 0, 'has Confirmed (upcoming) bookings');
    need(p, (await byId('posts', 'P15'))?.status === PostStatus.PUBLISHED, 'P15 not published');
    need(p, (await byId('itineraries', 'I6'))?.visibility === Visibility.PUBLIC, 'I6 not public');
    need(p, (await count('comments', { postId: oid(ids.P2), authorId: userId })) >= 1, 'no comment on P2');
    need(p, (await count('reviews', { userId, hotelId: oid(ids.H1) })) >= 1, 'no review in RV1');
    return { problems: p, details: `${u?.email}: P15, I6, a comment on P2 (C2), a review in RV1; no upcoming bookings` };
  });
  await check('U6', async () => {
    const p: string[] = [];
    const u = await user('U6');
    need(p, u?.status === AccountStatus.ACTIVE, 'not active');
    need(p, (await byId('flight_bookings', 'FB4'))?.status === BookingStatus.CONFIRMED, 'FB4 not Confirmed');
    need(p, (await count('posts', { authorId: oid(ids.U6), status: PostStatus.PUBLISHED })) >= 1, 'no published post');
    return { problems: p, details: `${u?.email}: FB4 Confirmed and a published post` };
  });
  await check('U7', async () => {
    const u = await user('U7');
    return { problems: u?.status === AccountStatus.ACTIVE ? [] : ['not active'], details: `${u?.email} active; password in the kit` };
  });
  for (const spec of ACCOUNTS.filter((a) => a.role.endsWith('MODERATOR'))) {
    await check(spec.key, async () => {
      const u = await user(spec.key);
      const expected = ids[spec.manages!];
      const ok = u?.status === AccountStatus.ACTIVE && u.mustChangePassword === false && String(u.moderatorAssignment?.providerId) === String(expected);
      const type = u?.moderatorAssignment?.providerType === ProviderType.AIRLINE ? 'airline' : 'hotel';
      return { problems: ok ? [] : [`not an active moderator of ${spec.manages} only`], details: `${u?.email}: ${type} ${spec.manages}` };
    });
  }
  await check('NEW-MOD', async () => {
    const taken = await count('users', { email: { $in: [LIVE_ACCOUNTS.newModeratorEmail, LIVE_ACCOUNTS.registrationEmail] } });
    return { problems: taken ? ['a live-creation email is already used: run reset'] : [], details: `unused: ${LIVE_ACCOUNTS.newModeratorEmail} (temporary password in the kit), ${LIVE_ACCOUNTS.registrationEmail} (ACC-S01)` };
  });
  await check('ACC-LIST', async () => {
    const n = await count('users', {});
    return { problems: n >= 11 ? [] : [`only ${n} accounts`], details: `${n} accounts across roles and statuses` };
  });
  await check('S1', async () => {
    const userId = oid(ids.U2);
    const idle = await one('sessions', { userId, revokedAt: null, lastActivityAt: { $lt: new Date(now.getTime() - 30 * 60_000) } });
    const active = await count('sessions', { userId, revokedAt: null, expiresAt: { $gt: now } });
    if (idle) return { problems: [], details: `U2 session idle since ${new Date(idle.lastActivityAt).toISOString()}` };
    return {
      problems: [active ? 'U2 has an active session: run re-apply --item=S1 right before ACC-S06' : 'no U2 session (or it was already removed after expiring): log in as U2 in the S1 browser, then run re-apply --item=S1'],
    };
  });

  // ------------------------------------------------------------------------------------------- flights
  const flight = (key: string) => byId('flights', key);
  const zoneOf = async (iata: string) => (await one('airports', { _id: iata }))?.timezone as string;
  await check('AL1', async () => {
    const p: string[] = [];
    const a = await byId('airlines', 'AL1');
    need(p, a?.isActive, 'not active');
    need(p, a?.logo?.url, 'no logo');
    need(p, a?.baggagePolicy?.extraBagPrice === 200 && a?.baggagePolicy?.maxExtraBags === 2, 'baggage policy is not 200 / 2 extra bags');
    const tiers = (a?.cancellationPolicy?.tiers ?? []).map((t: Doc) => `${t.daysBefore}:${t.refundPercent}`).sort().join(',');
    need(p, tiers === '1:20,3:50,7:100', `tiers ${tiers}`);
    need(p, (await one('users', { 'moderatorAssignment.providerId': oid(ids.AL1) }))?.email === ACCOUNTS.find((x) => x.key === 'M1')!.email, 'moderator is not M1');
    return { problems: p, details: `${a?.name} (${a?.code}), M1, logo, tiers 7d=100% 3d=50% 1d=20%, extra bag 200 (max 2)` };
  });
  await check('AL2', async () => {
    const owned = await count('flights', { airlineId: oid(ids.AL2), _id: { $in: ['F8', 'F10', 'F11'].map((k) => oid(ids[k])) } });
    return { problems: owned === 3 ? [] : ['F8, F10 and F11 are not all AL2 flights'], details: `${AIRLINES.AL2.name}, moderator M2, owns F8, F10, F11` };
  });
  await check('AL3 / H3', async () => {
    const exists = (await count('airlines', { code: LIVE_PROVIDERS.airline.code })) + (await count('hotels', { name: LIVE_PROVIDERS.hotel.name }));
    return { problems: exists ? ['already created: run reset'] : [], details: `not seeded: ${LIVE_PROVIDERS.airline.name} (${LIVE_PROVIDERS.airline.code}) and ${LIVE_PROVIDERS.hotel.name}; files in eval-kit/files` };
  });
  await check('AL4', async () => {
    const a = await byId('airlines', 'AL4');
    const f9 = await flight('F9');
    return { problems: a?.isActive && f9?.status === FlightStatus.SCHEDULED ? [] : ['AL4 inactive or F9 not Scheduled'], details: `${a?.name}, moderator M5, F9 Scheduled` };
  });
  const routeCheck = async (key: string, expect: { from: string; to: string; day: number; minFree?: number; exactFree?: number }) => {
    const p: string[] = [];
    const f = await flight(key);
    need(p, f?.status === FlightStatus.SCHEDULED, 'not Scheduled');
    need(p, f?.departureAirport === expect.from && f?.arrivalAirport === expect.to, `route ${f?.departureAirport}->${f?.arrivalAirport}`);
    need(p, f?.departureLocalDate === cal.day(expect.day), `departs ${f?.departureLocalDate}, expected ${cal.day(expect.day)}`);
    need(p, new Date(f?.departureAt).getTime() > now.getTime(), 'departure is not in the future');
    const eco = f && economy(f);
    if (expect.minFree !== undefined) need(p, eco && freeSeats(eco) >= expect.minFree, `only ${eco ? freeSeats(eco) : 0} free Economy seats`);
    if (expect.exactFree !== undefined) need(p, eco && freeSeats(eco) === expect.exactFree, `${eco ? freeSeats(eco) : 0} free Economy seats, expected ${expect.exactFree}`);
    return { f, p };
  };
  for (const key of ['F1', 'F2']) {
    await check(key, async () => {
      const spec = FLIGHTS.find((x) => x.key === key)!;
      const { f, p } = await routeCheck(key, { from: spec.from, to: spec.to, day: spec.day, minFree: 10 });
      const eco = f && economy(f);
      const bus = f?.cabins.find((c: Doc) => c.cabinClass === 'BUSINESS');
      need(p, eco?.price === 1000 && eco?.freeBags === 1 && eco?.maxBagKg === 23 && bus?.price === 2000, 'cabins are not Economy 1,000 (1 bag, 23 kg) and Business 2,000');
      return { problems: p, details: `${f?.flightNumber} ${spec.from}->${spec.to} ${cal.day(spec.day)}, Economy 1,000 (${eco ? freeSeats(eco) : 0} free), Business 2,000` };
    });
  }
  await check('F3', async () => {
    const spec = FLIGHTS.find((x) => x.key === 'F3')!;
    const { f, p } = await routeCheck('F3', { from: spec.from, to: spec.to, day: spec.day, exactFree: 1 });
    return { problems: p, details: `${f?.flightNumber} ${spec.from}->${spec.to}, exactly 1 free Economy seat` };
  });
  await check('F4', async () => {
    const spec = FLIGHTS.find((x) => x.key === 'F4')!;
    const { f, p } = await routeCheck('F4', { from: spec.from, to: spec.to, day: spec.day });
    for (const key of ['FB1', 'FB3']) {
      need(p, (await byId('flight_bookings', key))?.status === BookingStatus.CONFIRMED && (await successfulPayment(key)), `${key} not Confirmed with a Stripe payment`);
    }
    return { problems: p, details: `${f?.flightNumber} ${spec.from}->${spec.to} ${f && utcToLocal(f.departureAt, MAIN_CITY.zone)} Cairo; FB1 (U1), FB3 (U2)` };
  });
  await check('F5', async () => {
    const spec = FLIGHTS.find((x) => x.key === 'F5')!;
    const { f, p } = await routeCheck('F5', { from: spec.from, to: spec.to, day: spec.day });
    need(p, (await byId('flight_bookings', 'FB5'))?.status === BookingStatus.CONFIRMED, 'FB5 not Confirmed');
    return { problems: p, details: `${f?.flightNumber}; FB5 (U2)` };
  });
  await check('HOLD-F5', async () => {
    const hold = await one('flight_bookings', { 'segments.flightId': oid(ids.F5), status: BookingStatus.PENDING_PAYMENT, expiresAt: { $gt: now } });
    return hold
      ? { problems: [], details: `hold ${hold._id} by T12 expires ${new Date(hold.expiresAt).toISOString()}` }
      : { problems: ['no live hold: run re-apply --item=HOLD-F5 right before FLT-S08'] };
  });
  await check('F6', async () => {
    const f = await flight('F6');
    const fb6 = await byId('flight_bookings', 'FB6');
    const ok = f?.status === FlightStatus.DEPARTED && new Date(f.departureAt) < now && String(fb6?.userId) === String(ids.U1);
    return { problems: ok ? [] : ['not Departed in the past with FB6 (U1)'], details: `${f?.flightNumber} departed ${f?.departureLocalDate}` };
  });
  await check('F7', async () => {
    const f = await flight('F7');
    const [fromZone, toZone] = [await zoneOf(f?.departureAirport), await zoneOf(f?.arrivalAirport)];
    const ok = f && fromZone !== toZone && new Date(f.departureAt) > now;
    return {
      problems: ok ? [] : ['not a future flight between two zones'],
      details: f ? `${f.flightNumber} ${f.departureAirport}->${f.arrivalAirport}: departs ${utcToLocal(f.departureAt, fromZone)} ${fromZone} = ${new Date(f.departureAt).toISOString()}; arrives ${utcToLocal(f.arrivalAt, toZone)} ${toZone} = ${new Date(f.arrivalAt).toISOString()}` : '',
    };
  });
  await check('F8', async () => {
    const f = await flight('F8');
    return { problems: String(f?.airlineId) === String(ids.AL2) ? [] : ['not an AL2 flight'], details: `${f?.flightNumber} (AL2)` };
  });
  await check('F9', async () => {
    const f = await flight('F9');
    const ok = String(f?.airlineId) === String(ids.AL4) && f?.status === FlightStatus.SCHEDULED && (await byId('flight_bookings', 'FB4'))?.status === BookingStatus.CONFIRMED;
    return { problems: ok ? [] : ['not a Scheduled AL4 flight with FB4'], details: `${f?.flightNumber} ${f?.departureAirport}->${f?.arrivalAirport} ${f?.departureLocalDate}; FB4 (U6)` };
  });
  await check('F10 / F11', async () => {
    const f10 = await flight('F10');
    const f11 = await flight('F11');
    const ok = f10?.arrivalAirport === MAIN_CITY.airport && f10?.departureAirport !== MAIN_CITY.airport && f10?.departureLocalDate === cal.day(5) && f11?.departureAirport === MAIN_CITY.airport && f11?.arrivalAirport === f10?.departureAirport && f11?.departureLocalDate === cal.day(8);
    return { problems: ok ? [] : ['routes or dates differ from the Seed List'], details: `F10 ${f10?.departureAirport}->CAI ${f10?.departureLocalDate}; F11 CAI->${f11?.arrivalAirport} ${f11?.departureLocalDate}` };
  });
  const flightBooking = async (key: string, owner: string, flightKey: string, status: BookingStatus, paid = true) => {
    const p: string[] = [];
    const b = await byId('flight_bookings', key);
    need(p, String(b?.userId) === String(ids[owner]), `not ${owner}'s`);
    need(p, String(b?.segments?.[0]?.flightId) === String(ids[flightKey]), `not on ${flightKey}`);
    need(p, b?.status === status, `status ${b?.status}, expected ${status}`);
    if (paid) need(p, await successfulPayment(key), 'no succeeded Stripe payment');
    return { b, p };
  };
  await check('FB1', async () => {
    const { b, p } = await flightBooking('FB1', 'U1', 'F4', BookingStatus.CONFIRMED);
    return { problems: p, details: `${b?.reference}: U1, F4, Confirmed. Never cancel.` };
  });
  await check('FB2', async () => {
    const { b, p } = await flightBooking('FB2', 'U1', 'F7', BookingStatus.CANCELLED);
    const refund = await one('refunds', { bookingId: oid(ids.FB2) });
    need(p, refund?.stripeRefundId, 'no Stripe refund');
    return { problems: p, details: `${b?.reference}: Cancelled, refund ${refund?.amount} ${refund?.currency} (${refund?.status})` };
  });
  await check('FB3', async () => {
    const { b, p } = await flightBooking('FB3', 'U2', 'F4', BookingStatus.CONFIRMED);
    need(p, b?.pricing?.total === 1000 && b?.tripType === 'ONE_WAY' && b?.passengerCounts?.adults === 1 && b?.segments?.[0]?.cabinClass === 'ECONOMY', 'not 1 adult Economy one-way at 1,000');
    let quote = '';
    if (!p.length) {
      const q = await s.flightBookings.cancelForUser(String(ids.U2), String(ids.FB3), { confirm: false });
      quote = `refund if cancelled now: ${q.refundAmount} (${q.refundPercent}%, ${q.daysBefore} days before departure)`;
      if (q.refundAmount !== 500) quote += '. 500 is expected on D (5 days before departure).';
    }
    return { problems: p, details: `${b?.reference}: U2, F4, 1,000 EGP, Confirmed; ${quote}` };
  });
  await check('FB4', async () => {
    const { b, p } = await flightBooking('FB4', 'U6', 'F9', BookingStatus.CONFIRMED);
    return { problems: p, details: `${b?.reference}: U6, F9, Confirmed` };
  });
  await check('FB5', async () => {
    const { b, p } = await flightBooking('FB5', 'U2', 'F5', BookingStatus.CONFIRMED);
    return { problems: p, details: `${b?.reference}: U2, F5, Confirmed` };
  });
  await check('FB6', async () => {
    const { b, p } = await flightBooking('FB6', 'U1', 'F6', BookingStatus.COMPLETED);
    need(p, new Date(b?.firstDepartureAt) < now, 'departure not in the past');
    return { problems: p, details: `${b?.reference}: U1, F6, Completed (Past)` };
  });
  await check('FB7', async () => {
    const { b, p } = await flightBooking('FB7', 'U2', 'F3', BookingStatus.EXPIRED, false);
    need(p, new Date(b?.createdAt).getTime() < now.getTime() - 10 * 60_000, 'hold is not older than 10 minutes');
    need(p, await one('payments', { bookingId: oid(ids.FB7), status: PaymentStatus.CANCELLED, stripePaymentIntentId: /^pi_/ }), 'PaymentIntent not cancelled');
    need(p, economy((await flight('F3'))!)?.seatsHeld === 0, 'F3 still has held seats');
    return { problems: p, details: 'U2, F3, Expired, seat released, PaymentIntent cancelled' };
  });
  await check('EMPTY', async () => {
    const n = await count('flights', { departureAirport: EMPTY_SEARCH.from, arrivalAirport: EMPTY_SEARCH.to, departureLocalDate: cal.day(EMPTY_SEARCH.day) });
    return { problems: n ? ['flights exist on that route and date'] : [], details: `${EMPTY_SEARCH.from} -> ${EMPTY_SEARCH.to} on ${cal.day(EMPTY_SEARCH.day)}` };
  });

  // -------------------------------------------------------------------------------------------- hotels
  const rangeCovers = (room: Doc, from: number, toExclusive: number) =>
    (room.availabilityRanges ?? []).some((r: Doc) => new Date(r.startDate) <= dateOnlyToUtc(cal.day(from)) && new Date(r.endDate) >= dateOnlyToUtc(cal.day(toExclusive)));
  await check('H1', async () => {
    const p: string[] = [];
    const h = await byId('hotels', 'H1');
    need(p, h?.cityId === MAIN_CITY.cityId && h?.isActive, 'not an active Cairo hotel');
    need(p, h?.images?.length === 3, `${h?.images?.length} photos`);
    need(p, h?.amenities?.length && h?.starClass, 'no amenities or star class');
    need(p, h?.policies?.checkInTime === '14:00' && h?.policies?.checkOutTime === '12:00', 'check-in/out not 14:00/12:00');
    need(p, String((await one('users', { 'moderatorAssignment.providerId': oid(ids.H1) }))?._id) === String(ids.M3), 'moderator is not M3');
    for (const key of HOTELS.H1.rooms.map((r) => r.key)) need(p, rangeCovers((await byId('rooms', key))!, ROOM_AVAILABILITY.from, ROOM_AVAILABILITY.toExclusive), `${key} not available D+1 to D+30`);
    return { problems: p, details: `${h?.name}: M3, 3 photos, ${h?.starClass} stars, 14:00/12:00, tiers 7d/3d/1d, rating ${h?.ratingAvg} (${h?.ratingCount})` };
  });
  await check('H2', async () => {
    const p: string[] = [];
    const h = await byId('hotels', 'H2');
    need(p, (await count('reviews', { hotelId: oid(ids.H2) })) === 0, 'has reviews');
    need(p, String((await one('users', { 'moderatorAssignment.providerId': oid(ids.H2) }))?._id) === String(ids.M4), 'moderator is not M4');
    for (const key of ['H2-201', 'H2-202']) {
      const r = await byId('rooms', key);
      need(p, r?.maxOccupancy === 2 && r?.pricePerNight === 800 && (await takenNights(key, 5, 8)) === 0, `${key} not free (occupancy 2, 800) for D+5 to D+8`);
    }
    return { problems: p, details: `${h?.name}: M4, no reviews, 2 rooms (2 guests, 800/night) free D+5 to D+8` };
  });
  await check('H4', async () => {
    const p: string[] = [];
    const h = await byId('hotels', 'H4');
    need(p, h?.cityId === second.cityId, `not in ${second.label}`);
    for (const key of ['H4-301', 'H4-302']) need(p, (await takenNights(key, 7, 9)) === 0, `${key} not free D+7 to D+9`);
    return { problems: p, details: `${h?.name} (${second.label}), rooms free D+7 to D+9` };
  });
  const roomCheck = async (key: string, expect: { price?: number; free?: [number, number] }) => {
    const p: string[] = [];
    const r = await byId('rooms', key);
    need(p, String(r?.hotelId) === String(ids.H1) && r?.maxOccupancy === 2, 'not an H1 room for 2');
    if (expect.price) need(p, r?.pricePerNight === expect.price, `price ${r?.pricePerNight}`);
    if (expect.free) need(p, (await takenNights(key, expect.free[0], expect.free[1])) === 0, `not free D+${expect.free[0]} to D+${expect.free[1]}`);
    return { r, p };
  };
  for (const [key, price] of [['R1', 1000], ['R2', 1500], ['R3', 1200]] as const) {
    await check(key, async () => {
      const { r, p } = await roomCheck(key, { price, free: [5, 8] });
      return { problems: p, details: `Room ${r?.name}: ${price}/night, free D+5 to D+8` };
    });
  }
  const bookingOnRoom = async (bookingKey: string, roomKey: string) => String((await byId('hotel_bookings', bookingKey))?.rooms?.[0]?.roomId) === String(ids[roomKey]);
  await check('R4', async () => {
    const { r, p } = await roomCheck('R4', {});
    need(p, await bookingOnRoom('HB5', 'R4'), 'HB5 is not on R4');
    return { problems: p, details: `Room ${r?.name}: HB5 D+6 to D+7` };
  });
  await check('R5', async () => {
    const blocked = await count('room_nights', { roomId: oid(ids.R5), kind: RoomNightKind.BLOCKED, date: { $gte: dateOnlyToUtc(cal.day(R5_BLOCK.from)), $lt: dateOnlyToUtc(cal.day(R5_BLOCK.toExclusive)) } });
    return { problems: blocked === R5_BLOCK.toExclusive - R5_BLOCK.from ? [] : [`${blocked} blocked nights`], details: `Room 105 blocked D+${R5_BLOCK.from} to D+${R5_BLOCK.toExclusive - 1} (nights)` };
  });
  await check('R6', async () => {
    const { r, p } = await roomCheck('R6', { price: 2000 });
    need(p, (await count('hotel_bookings', { 'rooms.roomId': oid(ids.R6) })) === 0, 'has a reservation (no longer deletable)');
    return { problems: p, details: `Room ${r?.name}: 2,000/night, never reserved (deletable)` };
  });
  await check('R7', async () => {
    const { r, p } = await roomCheck('R7', { price: 2000 });
    need(p, await bookingOnRoom('HB1', 'R7'), 'HB1 is not on R7');
    return { problems: p, details: `Room ${r?.name}: 2,000/night, past reservation HB1 (deletion refused)` };
  });
  await check('R8', async () => {
    const { r, p } = await roomCheck('R8', { price: 900 });
    need(p, await bookingOnRoom('HB4', 'R8'), 'HB4 is not on R8');
    return { problems: p, details: `Room ${r?.name}: 900/night, HB4 D+5 to D+6` };
  });
  const hotelBooking = async (key: string, owner: string, room: string, status: BookingStatus, dates?: [number, number]) => {
    const p: string[] = [];
    const b = await byId('hotel_bookings', key);
    need(p, String(b?.userId) === String(ids[owner]), `not ${owner}'s`);
    need(p, String(b?.rooms?.[0]?.roomId) === String(ids[room]), `not on ${room}`);
    need(p, b?.status === status, `status ${b?.status}, expected ${status}`);
    if (dates) need(p, new Date(b?.checkIn).getTime() === dateOnlyToUtc(cal.day(dates[0])).getTime() && new Date(b?.checkOut).getTime() === dateOnlyToUtc(cal.day(dates[1])).getTime(), 'dates differ');
    return { b, p };
  };
  await check('HB1', async () => {
    const { b, p } = await hotelBooking('HB1', 'U1', 'R7', BookingStatus.COMPLETED);
    need(p, new Date(b?.checkOut) < dateOnlyToUtc(cal.d), 'check-out not before D');
    need(p, (await count('reviews', { bookingId: oid(ids.HB1) })) === 0, 'already reviewed');
    return { problems: p, details: `${b?.reference}: U1, R7, Completed, no review yet` };
  });
  await check('HB2', async () => {
    const { b, p } = await hotelBooking('HB2', 'U1', 'R1', BookingStatus.CONFIRMED, [20, 22]);
    need(p, await successfulPayment('HB2'), 'no succeeded Stripe payment');
    return { problems: p, details: `${b?.reference}: U1, R1, D+20 to D+22. Never cancel.` };
  });
  await check('HB3', async () => {
    const { b, p } = await hotelBooking('HB3', 'T12', 'R3', BookingStatus.EXPIRED);
    need(p, (await count('room_nights', { bookingId: oid(ids.HB3) })) === 0, 'rooms not released');
    need(p, await one('payments', { bookingId: oid(ids.HB3), status: PaymentStatus.CANCELLED }), 'PaymentIntent not cancelled');
    return { problems: p, details: `T12, R3, Expired, rooms released` };
  });
  await check('HB4', async () => {
    const { b, p } = await hotelBooking('HB4', 'U2', 'R8', BookingStatus.CONFIRMED, [5, 6]);
    need(p, b?.total === 900 && (await successfulPayment('HB4')), 'total is not 900 or not paid');
    let quote = '';
    if (!p.length) {
      const q = (await s.payments.cancelHotel(String(ids.U2), String(ids.HB4), { confirm: false })) as { cancellation: { refundAmount: number; refundPercent: number; daysBefore: number } };
      quote = `refund if cancelled now: ${q.cancellation.refundAmount} (${q.cancellation.refundPercent}%, ${q.cancellation.daysBefore} days before check-in)`;
      if (q.cancellation.refundAmount !== 450) quote += '. 450 is expected on D.';
    }
    return { problems: p, details: `${b?.reference}: U2, R8, 900 EGP; ${quote}` };
  });
  await check('HB5', async () => {
    const { b, p } = await hotelBooking('HB5', 'U2', 'R4', BookingStatus.CONFIRMED, [6, 7]);
    return { problems: p, details: `${b?.reference}: U2, R4, D+6 to D+7` };
  });
  await check('HB6', async () => {
    const { b, p } = await hotelBooking('HB6', 'U1', 'R2', BookingStatus.CANCELLED);
    const refund = await one('refunds', { bookingId: oid(ids.HB6) });
    need(p, refund?.stripeRefundId, 'no Stripe refund');
    return { problems: p, details: `${b?.reference}: Cancelled, refund ${refund?.amount} ${refund?.currency} (${refund?.status})` };
  });
  await check('RV1', async () => {
    const reviews = await col('reviews').find({ hotelId: oid(ids.H1) }).toArray();
    const p: string[] = [];
    need(p, reviews.length >= 11, `${reviews.length} reviews`);
    need(p, new Set(reviews.map((r) => String(r.userId))).size === reviews.length, 'two reviews by the same user');
    need(p, reviews.some((r) => String(r.userId) === String(ids.U5)), 'none by U5');
    need(p, new Set(reviews.map((r) => new Date(r.createdAt).toISOString().slice(0, 10))).size === reviews.length, 'dates not distinct');
    for (const r of reviews) need(p, (await one('hotel_bookings', { _id: r.bookingId }))?.status === BookingStatus.COMPLETED, 'a review without a Completed stay');
    return { problems: p, details: `${reviews.length} reviews on H1 by different users, incl. U5` };
  });

  // ------------------------------------------------------------------------------------------- payments
  await check('STR', async () => {
    const p: string[] = [];
    const paid = await col('payments').find({ status: PaymentStatus.SUCCEEDED }).toArray();
    need(p, paid.length && paid.every((x) => /^pi_/.test(x.stripePaymentIntentId ?? '')), 'a succeeded payment without a Stripe PaymentIntent');
    for (const coll of ['flight_bookings', 'hotel_bookings']) {
      for (const b of await col(coll).find({ status: { $in: [BookingStatus.CONFIRMED, BookingStatus.COMPLETED, BookingStatus.CANCELLED] } }).toArray()) {
        need(p, paid.some((x) => String(x.bookingId) === String(b._id) && x.amount === (b.total ?? b.pricing?.total) && x.currency === 'EGP'), `booking ${b.reference ?? b._id} has no succeeded EGP payment equal to its total`);
      }
    }
    const refunds = await count('refunds', { stripeRefundId: /^re_/ });
    need(p, refunds >= 1, 'no Stripe refund yet');
    if (options.stripe && options.stripeSecretKey) {
      for (const x of paid) {
        const res = await fetch(`https://api.stripe.com/v1/payment_intents/${encodeURIComponent(x.stripePaymentIntentId)}`, { headers: { Authorization: `Bearer ${options.stripeSecretKey}` } });
        const intent = (await res.json()) as { status?: string; amount_received?: number; currency?: string };
        need(p, res.ok && intent.status === 'succeeded' && intent.currency === 'egp', `Stripe says ${x.stripePaymentIntentId} is ${intent.status ?? 'unknown'}`);
      }
    }
    return { problems: p, details: `${paid.length} succeeded test PaymentIntents (EGP), ${refunds} Stripe refunds${options.stripe ? '; every PaymentIntent re-read from Stripe' : ' (add --stripe to re-read them from Stripe)'}` };
  });

  // ---------------------------------------------------------------------------------------- itineraries
  const itinerary = (key: string) => byId('itineraries', key);
  await check('I1', async () => {
    const p: string[] = [];
    const i = await itinerary('I1');
    need(p, String(i?.ownerId) === String(ids.U1) && i?.visibility === Visibility.PRIVATE && plan.itineraryCountries.every((c) => i?.countries?.includes(c)), `not U1, private, countries ${plan.itineraryCountries.join(' + ')}`);
    need(p, new Date(i?.startDate).getTime() === dateOnlyToUtc(cal.day(5)).getTime(), 'does not start on D+5');
    need(p, (i?.days ?? []).map((d: Doc) => d.cityId).join(',') === [MAIN_CITY.cityId, MAIN_CITY.cityId, second.cityId, second.cityId].join(','), `days are not Cairo, Cairo, ${second.label}, ${second.label}`);
    need(p, (i?.days ?? []).every((d: Doc) => d.notes && d.activities.length >= 1), 'a day without notes or an activity');
    return { problems: p, details: `"${i?.title}": 4 days from ${cal.day(5)}` };
  });
  await check('I2', async () => {
    const p: string[] = [];
    const i = await itinerary('I2');
    need(p, i?.visibility === Visibility.PUBLIC && /nile/i.test(i?.title) && i?.days?.length === 5, 'not public, "Nile", 5 days');
    need(p, i?.days?.some((d: Doc) => d.activities.some((a: Doc) => a.images.length)), 'no activity images');
    need(p, i?.days?.some((d: Doc) => d.budgets.length) && i?.transportCosts?.length, 'no budget or transport entries');
    return { problems: p, details: `"${i?.title}": public, 5 days, images, budget and transport` };
  });
  await check('I3 / I3c', async () => {
    const i3 = await itinerary('I3');
    const c = await itinerary('I3c');
    const ok = i3?.days?.length === 60 && i3.visibility === Visibility.PUBLIC && String(c?.ownerId) === String(ids.U2) && String(c?.clonedFrom?.itineraryId) === String(ids.I3);
    return { problems: ok ? [] : ['I3 is not a public 60-day itinerary cloned by U2'], details: `"${i3?.title}" (60 days), clone by U2` };
  });
  await check('I4', async () => {
    const i = await itinerary('I4');
    const entries: { what: string; amount: number; currency: string }[] = [];
    for (const d of i?.days ?? []) {
      for (const b of d.budgets) entries.push({ what: b.category, amount: b.amount, currency: b.currency });
      for (const a of d.activities) if (a.cost) entries.push({ what: 'ACTIVITY', ...a.cost });
    }
    for (const t of i?.transportCosts ?? []) entries.push({ what: 'INTERCITY', amount: t.amount, currency: t.currency });
    const signature = entries.map((e) => `${e.what}:${e.amount}`).sort().join(',');
    const ok = i?.visibility === Visibility.PRIVATE && entries.every((e) => e.currency === 'EGP') && signature === 'ACCOMMODATION:2000,ACTIVITY:700,FOOD:500,INTERCITY:1000,IN_CITY_TRANSPORT:300';
    return { problems: ok ? [] : [`entries ${signature}`], details: `"${i?.title}": total ${entries.reduce((n, e) => n + e.amount, 0)} EGP` };
  });
  await check('I5', async () => {
    const i = await itinerary('I5');
    const budgets = (i?.days ?? []).flatMap((d: Doc) => d.budgets);
    const costs = (i?.days ?? []).flatMap((d: Doc) => d.activities.filter((a: Doc) => a.cost).map((a: Doc) => a.cost));
    const ok = budgets.length === 1 && budgets[0].amount === 1000 && budgets[0].currency === 'EGP' && costs.length === 1 && costs[0].amount === 50 && costs[0].currency === 'USD' && !(i?.transportCosts ?? []).length;
    return { problems: ok ? [] : ['not exactly food 1,000 EGP + an activity of 50 USD'], details: `"${i?.title}": 1,000 EGP + 50 USD` };
  });
  await check('I6 / I7', async () => {
    const i6 = await itinerary('I6');
    const i7 = await itinerary('I7');
    const ok = i6?.visibility === Visibility.PUBLIC && String(i6.ownerId) === String(ids.U5) && i7?.visibility === Visibility.PUBLIC && String(i7.ownerId) === String(ids.U2);
    return { problems: ok ? [] : ['I6 (U5) or I7 (U2) is not public'], details: `"${i6?.title}" (U5), "${i7?.title}" (U2, reported in REP4)` };
  });
  await check('FX1', async () => {
    const today = now.toISOString().slice(0, 10);
    const r = await col('exchange_rates').find({}).sort({ fetchedAt: -1 }).limit(1).next();
    const ok = r && new Date(r.fetchedAt).toISOString().slice(0, 10) === today && r.base === 'USD' && r.rates?.EGP;
    return { problems: ok ? [] : ['no rates cached today: run re-apply --item=FX1'], details: r ? `rates of ${r.rateDate}, fetched ${new Date(r.fetchedAt).toISOString()} (USD base, EGP ${r.rates?.EGP})` : '' };
  });
  manual('FXF', 'Stop the backend; run re-apply --item=FX-STALE; start it with FXRATES_API_BASE_URL set to a failing URL in that terminal (EVALUATION_DAY.md). Restart normally afterwards.');

  // ----------------------------------------------------------------------------------------------- blog
  const postDoc = (key: string) => byId('posts', key);
  await check('P1', async () => {
    const x = await postDoc('P1');
    const ok = String(x?.authorId) === String(ids.U1) && x?.status === PostStatus.DRAFT && x?.tags?.length === 2 && x?.images?.length === 1;
    return { problems: ok ? [] : ['not a U1 draft with 2 tags and 1 image'], details: `"${x?.title}"` };
  });
  await check('P2', async () => {
    const p: string[] = [];
    const x = await postDoc('P2');
    need(p, String(x?.authorId) === String(ids.U1) && x?.status === PostStatus.PUBLISHED, 'not published by U1');
    need(p, ['egypt', 'nile'].every((t) => x?.tags?.includes(t)), 'tags are not egypt + nile');
    need(p, x?.images?.length === 2 && x.images.every((i: Doc) => /image\/(jpeg|png)/.test(i.mimeType)), 'not 2 JPG/PNG images');
    return { problems: p, details: `"${x?.title}": ${x?.likeCount} likes, ${x?.commentCount} comments` };
  });
  await check('P3', async () => {
    const x = await postDoc('P3');
    return { problems: String(x?.authorId) === String(ids.U2) && x?.status === PostStatus.PUBLISHED ? [] : ['not published by U2'], details: `"${x?.title}"` };
  });
  await check('P4-P14', async () => {
    const p: string[] = [];
    const posts = await Promise.all(Array.from({ length: 11 }, (_, i) => postDoc(`P${i + 4}`)));
    need(p, posts.every((x) => x?.status === PostStatus.PUBLISHED && /luxor/i.test(`${x.title} ${x.body}`) && x.tags.includes('luxor')), 'not all published with "Luxor" and tag luxor');
    need(p, new Set(posts.map((x) => String(x?.authorId))).size === 11, 'authors not all different');
    const scores = posts.map((x) => x?.likeCount + x?.commentCount);
    need(p, new Set(scores.slice(0, 9)).size === 9 && !scores.slice(0, 9).includes(scores[9]) && scores[9] === scores[10], `scores ${scores.join(',')}`);
    need(p, posts[9]?.publishedAt && posts[10]?.publishedAt && new Date(posts[9]!.publishedAt).getTime() !== new Date(posts[10]!.publishedAt).getTime(), 'P13 and P14 have the same date');
    return { problems: p, details: `scores ${scores.join(', ')} (P13 = P14, different dates)` };
  });
  await check('C1 / L1', async () => {
    const c1 = await byId('comments', 'C1');
    const liked = await one('likes', { postId: oid(ids.P2), userId: oid(ids.U2) });
    return { problems: String(c1?.authorId) === String(ids.U2) && String(c1?.postId) === String(ids.P2) && liked ? [] : ['U2 comment or like on P2 missing'], details: 'U2 commented on and liked P2' };
  });
  await check('IMG', async () => {
    const dir = options.kitDir ? join(options.kitDir, 'files') : '';
    const files = dir && existsSync(dir) ? readdirSync(dir) : [];
    const required = ['valid.jpg', 'valid.png', 'doc.pdf', 'big.jpg', 'airline-logo.png'];
    const missing = required.filter((f) => !files.includes(f));
    const extra = files.filter((f) => /^image-\d\.(jpg|png)$/.test(f)).length;
    return { problems: [...missing.map((f) => `${f} missing`), ...(extra >= 6 ? [] : ['fewer than 6 valid images'])], details: `eval-kit/files: ${files.length} files` };
  });
  await check('REP1-REP4', async () => {
    const reports = await col('reports').find({ _id: { $in: ['REP1', 'REP2', 'REP3', 'REP4'].map((k) => oid(ids[k])) } }).toArray();
    const ok = reports.length === 4 && reports.every((r) => r.status === ReportStatus.OPEN) && new Set(reports.map((r) => String(r.reporterId))).size === 4;
    return { problems: ok ? [] : ['not 4 open reports by different users'], details: 'P5 (post), C2 on P2 (comment), a review in RV1, I7 (itinerary)' };
  });
  await check('MOD1', async () => {
    const p6 = await postDoc('P6');
    const c3 = await byId('comments', 'C3');
    const reported = await count('reports', { targetId: { $in: [oid(ids.P6), oid(ids.C3)] } });
    return { problems: p6 && c3 && !p6.isHidden && !c3.isHidden && !reported ? [] : ['P6 or C3 is reported or hidden'], details: 'P6 and C3 visible and not reported' };
  });
  await check('LOG1', async () => {
    const n = await count('audit_logs', { actorId: oid(ids.A1) });
    return { problems: n >= 3 ? [] : [`${n} admin audit entries`], details: `${n} earlier admin actions in the audit log` };
  });
  await check('NOT1', async () => {
    const unread = await col('notifications').find({ userId: oid(ids.U1), readAt: null }).toArray();
    const types = new Set(unread.map((n) => n.type));
    const p: string[] = [];
    need(p, types.has(NotificationType.BOOKING_CONFIRMED), 'no unread booking confirmation');
    need(p, types.has(NotificationType.BOOKING_CANCELLED) || types.has(NotificationType.REFUND_CREATED) || types.has(NotificationType.REFUND_STATUS_CHANGED), 'no unread cancellation/refund');
    need(p, types.has(NotificationType.FLIGHT_SCHEDULE_CHANGED), 'no unread schedule change');
    return { problems: p, details: `${unread.length} unread for U1: ${[...types].join(', ')}` };
  });
  manual('REN1-REN3', 'Static/ISR: /blog/[id], /authors/[id], /explore/[id]. Dynamic: search, private itinerary, bookings, dashboards. Client: blog and itinerary editors. See docs/frontend/rendering.md.');
  await check('BUILD', async () => {
    const file = options.repoRoot ? join(options.repoRoot, 'docs', 'evaluation', 'next-build-output.txt') : '';
    return { problems: file && existsSync(file) ? [] : ['docs/evaluation/next-build-output.txt missing: run npm run build:record in frontend/'], details: 'saved next build output' };
  });
  manual('BON-*', 'No bonus is claimed: none is implemented (traceability: every bonus row is Deferred).');
  return rows;
}

/** One line per row: Seed ID | status | details. */
export function formatCheck(rows: CheckRow[]): string {
  const width = Math.max(...rows.map((r) => r.id.length));
  return rows.map((r) => `${r.id.padEnd(width)} | ${r.status.padEnd(7)} | ${r.details}`).join('\n');
}
