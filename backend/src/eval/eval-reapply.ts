// Owner: Member 1. Re-creates the time-sensitive Seed List rows right before (or during) the evaluation slot:
//  - HOLD-F5: a fresh 10-minute Pending Payment hold on F5 (FLT-22), owned by T12, through the real hold service;
//  - U4: 5 failed logins through the real login, so the lock (ACC-05) expires 15 minutes from now;
//  - S1: U2's latest session backdated so its last authenticated request is 31 minutes old (ACC-06);
//  - FX1: today's exchange rates fetched and cached (ITN-18);
//  - FX-STALE: the cached rates marked as fetched yesterday, so a backend started with a failing FX URL shows
//    the stale fallback with the old rate date (FXF, ITN-S05).
// Each item can run alone (--item=HOLD-F5) or all together (--item=all: HOLD-F5, U4, S1, FX1).
import { INestApplicationContext } from '@nestjs/common';
import { Types } from 'mongoose';
import { BookingStatus, CabinClass, PassengerType, TripType } from '../common/enums';
import { LIMITS } from '../common/constants';
import type { EvalPlan } from './eval-plan';
import { evalServices } from './eval-seed';
import { ACCOUNTS, META_COLLECTION } from './seed-list';

export const REAPPLY_ITEMS = ['HOLD-F5', 'U4', 'S1', 'FX1', 'FX-STALE'] as const;
export type ReapplyItem = (typeof REAPPLY_ITEMS)[number];
/** What --item=all runs. FX-STALE is only for the FX failure demo, so it is never part of "all". */
export const REAPPLY_ALL: ReapplyItem[] = ['HOLD-F5', 'U4', 'S1', 'FX1'];

export interface ReapplyResult {
  item: ReapplyItem;
  ok: boolean;
  details: string;
}

export interface EvalMeta {
  d: string;
  ids: Record<string, string | string[]>;
  newModeratorPassword: string;
  /** The run's plan, with the second city (A-72). */
  plan: EvalPlan;
}

export async function readEvalMeta(app: INestApplicationContext): Promise<EvalMeta> {
  const meta = await evalServices(app).connection.collection(META_COLLECTION).findOne({ _id: 'seed' as unknown as Types.ObjectId });
  if (!meta) throw new Error('The evaluation database has not been seeded yet: run the seed script first.');
  return meta as unknown as EvalMeta;
}

const email = (key: string) => ACCOUNTS.find((a) => a.key === key)!.email;
const time = (date: Date) => date.toISOString().replace('.000Z', 'Z');

export async function reapply(app: INestApplicationContext, item: ReapplyItem, options: { password: string; allSessions?: boolean; now?: Date }): Promise<ReapplyResult> {
  const s = evalServices(app);
  const { ids } = await readEvalMeta(app);
  const db = s.connection;
  const now = options.now ?? new Date();

  if (item === 'HOLD-F5') {
    const ownerId = ids.T12 as string;
    const flightId = ids.F5 as string;
    // A hold from an earlier run that is still pending: expire it first, through the real expiry, so its seat is released.
    await db.collection('flight_bookings').updateMany(
      { userId: new Types.ObjectId(ownerId), 'segments.flightId': new Types.ObjectId(flightId), status: BookingStatus.PENDING_PAYMENT },
      { $set: { expiresAt: new Date(now.getTime() - 1000) } },
    );
    await s.flightBookings.expireExpiredHolds();
    const flight = await db.collection('flights').findOne({ _id: new Types.ObjectId(flightId) });
    const cabin = (flight!.cabins as { _id: Types.ObjectId; cabinClass: CabinClass }[]).find((c) => c.cabinClass === CabinClass.ECONOMY)!;
    const hold = await s.flightBookings.hold(ownerId, {
      tripType: TripType.ONE_WAY,
      segments: [{ flightId, cabinId: String(cabin._id) }],
      passengerCounts: { adults: 1, children: 0, infants: 0 },
    });
    await s.flightBookings.addPassengers(ownerId, {
      bookingId: hold.id,
      passengers: [{ type: PassengerType.ADULT, fullName: ACCOUNTS.find((a) => a.key === 'T12')!.name, dateOfBirth: '1990-02-03', documentNumber: `HOLD${now.getTime() % 100000}`, extraBags: [] }],
    });
    await db.collection(META_COLLECTION).updateOne({ _id: 'seed' as unknown as Types.ObjectId }, { $set: { 'ids.HOLD-F5': hold.id } });
    const booking = await db.collection('flight_bookings').findOne({ _id: new Types.ObjectId(hold.id) });
    return { item, ok: true, details: `Pending Payment hold ${hold.id} on F5 for ${email('T12')}, expires ${time(booking!.expiresAt as Date)}.` };
  }

  if (item === 'U4') {
    const userId = new Types.ObjectId(ids.U4 as string);
    // Start from a clean counter so exactly 5 real failures lock it for 15 minutes from now.
    await db.collection('users').updateOne({ _id: userId }, { $set: { failedLoginCount: 0, lockedUntil: null } });
    const wrong = `${options.password}-wrong`;
    for (let i = 0; i < LIMITS.failedLoginsBeforeLock; i++) {
      await s.auth.login({ email: email('U4'), password: wrong }).catch(() => undefined);
    }
    const user = await db.collection('users').findOne({ _id: userId });
    const lockedUntil = user!.lockedUntil as Date | null;
    const ok = !!lockedUntil && lockedUntil.getTime() > Date.now();
    return { item, ok, details: ok ? `${email('U4')}: ${user!.failedLoginCount} failed logins, locked until ${time(lockedUntil!)}.` : `${email('U4')} is not locked.` };
  }

  if (item === 'S1') {
    const userId = new Types.ObjectId(ids.U2 as string);
    const live = await db
      .collection('sessions')
      .find({ userId, revokedAt: null, expiresAt: { $gt: now } })
      .sort({ lastActivityAt: -1 })
      .toArray();
    if (!live.length) {
      return { item, ok: false, details: `${email('U2')} has no active session. Log in as U2 in the browser kept for S1, then run this item again.` };
    }
    const targets = options.allSessions ? live : live.slice(0, 1);
    const idleSince = new Date(now.getTime() - (LIMITS.sessionIdleMinutes + 1) * 60_000);
    await db.collection('sessions').updateMany(
      { _id: { $in: targets.map((t) => t._id) } },
      { $set: { lastActivityAt: idleSince, expiresAt: new Date(now.getTime() - 60_000) } },
    );
    return {
      item,
      ok: true,
      details: `${targets.length} U2 session(s) backdated: last authenticated request at ${time(idleSince)} (more than ${LIMITS.sessionIdleMinutes} minutes ago). The next request from that browser is refused with 401 SESSION_EXPIRED. MongoDB's TTL index removes the session document within about a minute.`,
    };
  }

  if (item === 'FX1') {
    const rates = await s.exchangeRates.getRates(now);
    return { item, ok: !rates.stale, details: `Rates of ${rates.rateDate} (base ${rates.base}, EGP ${rates.rates.EGP ?? '?'}), ${rates.stale ? 'STALE: the API could not be reached' : 'fetched today'}.` };
  }

  // FX-STALE
  const latest = await db.collection('exchange_rates').find({}).sort({ rateDate: -1, fetchedAt: -1 }).limit(1).next();
  if (!latest) return { item, ok: false, details: 'No cached rates yet: run --item=FX1 first.' };
  const yesterday = new Date(now.getTime() - 86_400_000);
  await db.collection('exchange_rates').updateOne({ _id: latest._id }, { $set: { fetchedAt: yesterday } });
  return {
    item,
    ok: true,
    details: `Cached rates of ${latest.rateDate as string} marked as fetched on ${time(yesterday)}. A backend started with a failing FXRATES_API_BASE_URL now shows them as stale.`,
  };
}
