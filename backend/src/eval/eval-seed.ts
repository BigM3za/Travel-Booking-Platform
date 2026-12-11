// Owner: Member 1. The final evaluation seed (Seed List, docs/evaluation/). It runs inside the Nest application
// context and goes through the real services wherever it can, so business rules, audit entries (LOG1),
// notifications (NOT1), uploads (GEN-08) and payments are real:
//  - every paid booking is held, its policies accepted, paid with the Stripe TEST method pm_card_visa through
//    PaymentsService, and confirmed by syncPaymentFromStripe: the webhook's success path, after reading the
//    PaymentIntent back from Stripe (A-68). No fake Stripe ids;
//  - cancelled rows (FB2, HB6) are cancelled through the cancel endpoints' services: real Stripe refunds (STR);
//  - expired rows (FB7, HB3) are paid with pm_card_chargeDeclined, their hold is aged past 10 minutes, and the
//    real expiry jobs release the inventory and cancel the PaymentIntent in Stripe;
//  - history rows the services refuse (past dates: F6, FB6, HB1 and the RV1 stays) are booked and paid on a
//    future date like any other booking, then moved into the past by direct writes (A-70).
// It never deletes anything; it refuses a database that already holds data (run reset first).
import { INestApplicationContext } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { randomInt } from 'node:crypto';
import { Connection, Types } from 'mongoose';
import { AccountsService } from '../accounts/accounts.service';
import { AuthService } from '../accounts/auth.service';
import { CommentsService } from '../blog/comments.service';
import { LikesService } from '../blog/likes.service';
import { PostsService } from '../blog/posts.service';
import type { AuthUser } from '../common/auth/auth-user';
import { PLATFORM_CURRENCY } from '../common/constants';
import {
  AccountStatus,
  BookingStatus,
  BookingType,
  BudgetCategory,
  CabinClass,
  ContentType,
  FlightStatus,
  PassengerType,
  PaymentStatus,
  PostStatus,
  ProviderType,
  Role,
  TripType,
  Visibility,
} from '../common/enums';
import { hashPassword, isValidPassword } from '../common/security/password';
import { localDateOf, localToUtc, utcToLocal } from '../common/time';
import { ALL_SCHEMAS, getModel, ModelName } from '../database/schema-registry';
import { ExchangeRatesService } from '../exchange-rates/exchange-rates.service';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { AirlineLogoService } from '../flights/airline-logo.service';
import { AirlinesService } from '../flights/airlines.service';
import { FlightsService } from '../flights/flights.service';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';
import { AvailabilityAction } from '../hotels/dto/availability.dto';
import { HotelsService } from '../hotels/hotels.service';
import { ReviewsService } from '../hotels/reviews.service';
import { RoomAvailabilityService } from '../hotels/room-availability.service';
import { RoomsService } from '../hotels/rooms.service';
import { ItinerariesService } from '../itineraries/itineraries.service';
import { ReportsService } from '../moderation/reports.service';
import { PaymentsService } from '../payments/payments.service';
import { buildReferenceData, ReferenceData, seedReferenceData, timezoneMaps } from '../seed/reference-data.seed';
import { EvalCalendar, EvalRefusedError } from './eval-config';
import * as img from './images';
import {
  ACCOUNTS,
  AIRLINES,
  F4_NEW_DEPARTS,
  FLIGHTS,
  FlightSpec,
  HOTEL_CHECK_IN,
  HOTEL_CHECK_OUT,
  HotelKey,
  HOTELS,
  KEPT_COLLECTIONS,
  MAIN_CITY,
  META_COLLECTION,
  R5_BLOCK,
  REFUND_TIERS,
  ROOM_AVAILABILITY,
  RV1_RATINGS,
  RV1_REVIEWERS,
  RV1_ROOMS,
  SEARCH_POSTS,
  SECOND_CITY,
} from './seed-list';

export class EvalSeedError extends Error {}

export interface EvalSeedOptions {
  /** The evaluation date D (YYYY-MM-DD, Cairo). */
  d: string;
  /** EVAL_PASSWORD: the password of every evaluation account. */
  password: string;
  /** The official reference data; the default is the exported official file. */
  reference?: ReferenceData;
  now?: Date;
  log?: (message: string) => void;
}

/** Seed ID -> document id(s). Stored in eval_meta for the check and re-apply scripts. */
export type EvalIds = Record<string, string | string[]>;

export interface EvalSeedResult {
  d: string;
  ids: EvalIds;
  /** A temporary password for the moderator created live (NEW-MOD); random, meets ACC-01. */
  newModeratorPassword: string;
  warnings: string[];
}

/** The services the evaluation scripts use, resolved from the Nest context. */
export function evalServices(app: INestApplicationContext) {
  const get = <T>(type: new (...args: any[]) => T) => app.get(type, { strict: false });
  return {
    connection: app.get<Connection>(getConnectionToken()),
    auth: get(AuthService),
    accounts: get(AccountsService),
    airlines: get(AirlinesService),
    airlineLogo: get(AirlineLogoService),
    flights: get(FlightsService),
    flightBookings: get(FlightBookingsService),
    hotels: get(HotelsService),
    rooms: get(RoomsService),
    availability: get(RoomAvailabilityService),
    hotelBookings: get(HotelBookingsService),
    reviews: get(ReviewsService),
    payments: get(PaymentsService),
    itineraries: get(ItinerariesService),
    posts: get(PostsService),
    comments: get(CommentsService),
    likes: get(LikesService),
    reports: get(ReportsService),
    exchangeRates: get(ExchangeRatesService),
  };
}
export type EvalServices = ReturnType<typeof evalServices>;

/**
 * Stops before writing anything if the second Egyptian city or its airport (SECOND_CITY) is not in the official
 * reference data. They are never invented.
 */
export function assertSecondCity(reference: ReferenceData): void {
  const missing: string[] = [];
  const city = reference.cities.find((c: { _id: string }) => c._id === SECOND_CITY.cityId);
  const airport = reference.airports.find((a: { _id: string }) => a._id === SECOND_CITY.airport);
  if (!city) missing.push(`city "${SECOND_CITY.cityId}" (${SECOND_CITY.label}, country EG) in Cities.csv`);
  else if ((city as { countryCode: string }).countryCode !== MAIN_CITY.countryCode) missing.push(`city "${SECOND_CITY.cityId}" must be in country EG`);
  if (!airport) missing.push(`airport "${SECOND_CITY.airport}" (city_id ${SECOND_CITY.cityId}, with its IANA time_zone) in Airports.csv`);
  else if ((airport as { cityId: string }).cityId !== SECOND_CITY.cityId) missing.push(`airport "${SECOND_CITY.airport}" must belong to city "${SECOND_CITY.cityId}"`);
  if (missing.length) {
    throw new EvalRefusedError(
      'Refusing to seed: the official reference datasets (docs/requirements/Mock Data.xlsx, exported to ' +
        'backend/src/seed/data/reference-data.json) are missing what the Seed List needs for F1, F2, H4, I1, I2 and I4:\n - ' +
        missing.join('\n - ') +
        '\nNothing was written. Add the updated official datasets, run `python -I docs/requirements/scripts/parse_excel.py`, ' +
        'then seed again. These records are never invented.',
    );
  }
}

/** Refuses a database that already holds evaluation data (anything beyond the reference collections). */
export async function assertEmptyEvalDatabase(connection: Connection): Promise<void> {
  const collections = await connection.db!.listCollections({}, { nameOnly: true }).toArray();
  for (const { name } of collections) {
    if ((KEPT_COLLECTIONS as readonly string[]).includes(name) || name.startsWith('system.')) continue;
    if ((await connection.collection(name).estimatedDocumentCount()) > 0) {
      throw new EvalRefusedError(`Refusing to seed: the evaluation database already has data (collection "${name}"). Run the reset script, which wipes it and seeds again.`);
    }
  }
}

/** A random temporary password that meets ACC-01 (for NEW-MOD). */
export function temporaryPassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
  let out = '';
  for (let i = 0; i < 10; i++) out += letters[randomInt(letters.length)];
  out += String(randomInt(10, 100));
  if (!isValidPassword(out)) throw new Error('Generated temporary password breaks ACC-01');
  return out;
}

const PICTURES = [img.nileSunset, img.dunes, img.columns, img.hotelFacade, img.pool, img.room, img.skyline];

export async function runEvalSeed(app: INestApplicationContext, options: EvalSeedOptions): Promise<EvalSeedResult> {
  const s = evalServices(app);
  const log = options.log ?? (() => undefined);
  const cal = new EvalCalendar(options.d, options.now);
  const reference = options.reference ?? buildReferenceData();
  const zones = timezoneMaps(reference);
  const ids: EvalIds = {};
  const warnings: string[] = [];
  const db = s.connection;
  const raw = (name: string) => db.collection(name);

  // ------------------------------------------------------------------------------------------ 0. safety
  assertSecondCity(reference);
  await assertEmptyEvalDatabase(db);
  for (const name of Object.keys(ALL_SCHEMAS) as ModelName[]) await getModel(db, name).createIndexes();
  await seedReferenceData(db, reference);
  log(`Reference data loaded (official ids). D = ${cal.d}; history rows end on ${cal.historyEnd}.`);

  // ------------------------------------------------------------------------------------- 1. accounts
  const users = new Map<string, AuthUser>();
  const names = new Map<string, string>();
  const adminSpec = ACCOUNTS.find((a) => a.key === 'A1')!;
  const [admin] = await getModel(db, 'User').create([
    {
      email: adminSpec.email,
      name: adminSpec.name,
      role: Role.ADMIN,
      passwordHash: await hashPassword(options.password),
      preferredCurrency: PLATFORM_CURRENCY,
      mustChangePassword: false,
    },
  ]);
  users.set('A1', { id: String(admin._id), email: adminSpec.email, role: Role.ADMIN });
  names.set('A1', adminSpec.name);
  ids.A1 = String(admin._id);
  const adminUser = users.get('A1')!;

  for (const spec of ACCOUNTS.filter((a) => a.role === 'USER')) {
    const account = await s.auth.register({ name: spec.name, email: spec.email, password: options.password, acceptTerms: true });
    users.set(spec.key, { id: account.id, email: spec.email, role: Role.USER });
    names.set(spec.key, spec.name);
    ids[spec.key] = account.id;
    await s.accounts.updateProfile(account.id, { preferredCurrency: 'EGP' });
  }
  const user = (key: string) => {
    const found = users.get(key);
    if (!found) throw new Error(`Seed data error: unknown account ${key}`);
    return found;
  };
  log(`Accounts: admin and ${ACCOUNTS.filter((a) => a.role === 'USER').length} travellers registered.`);

  // ------------------------------------------------------------------------------------- 2. airlines
  const airlineIds = new Map<string, string>();
  for (const [key, spec] of Object.entries(AIRLINES)) {
    const airline = await s.airlines.create({ name: spec.name, code: spec.code }, adminUser);
    const id = String(airline._id);
    airlineIds.set(key, id);
    ids[key] = id;
    await s.airlines.setBaggagePolicy(id, key === 'AL1' ? { extraBagPrice: 200, maxExtraBags: 2 } : { extraBagPrice: 150, maxExtraBags: 1 });
    await s.airlines.setCancellationPolicy(id, { tiers: REFUND_TIERS });
    await s.airlineLogo.setLogo(id, img.uploadFile(img.png(img.airlineLogo(spec.logo), 256, 256), `${spec.code.toLowerCase()}-logo.png`));
  }

  // ---------------------------------------------------------------------------------------- 3. hotels
  const hotelIds = new Map<string, string>();
  const roomIds = new Map<string, string>();
  for (const key of Object.keys(HOTELS) as HotelKey[]) {
    const spec = HOTELS[key];
    const hotel = await s.hotels.create(
      { name: spec.name, address: spec.address, cityId: spec.cityId, countryCode: spec.countryCode, description: spec.description, starClass: spec.starClass, amenities: [...spec.amenities] },
      adminUser,
    );
    const hotelId = String(hotel._id);
    hotelIds.set(key, hotelId);
    ids[key] = hotelId;
    await s.hotels.setPolicies(hotelId, { checkInTime: HOTEL_CHECK_IN, checkOutTime: HOTEL_CHECK_OUT, cancellationTiers: REFUND_TIERS });
    for (let i = 0; i < spec.photos; i++) {
      const paint = [img.hotelFacade, img.pool, img.room][i % 3];
      const file = i % 2 === 0 ? img.uploadFile(img.jpeg(paint), `${key.toLowerCase()}-photo-${i + 1}.jpg`) : img.uploadFile(img.png(paint), `${key.toLowerCase()}-photo-${i + 1}.png`);
      await s.hotels.addImage(hotelId, file);
    }
    for (const room of spec.rooms) {
      const created = await s.rooms.create(hotelId, { name: room.name, type: room.type, beds: room.beds, maxOccupancy: room.maxOccupancy, pricePerNight: room.pricePerNight });
      roomIds.set(room.key, created._id);
      ids[room.key] = created._id;
      await s.availability.addRange(hotelId, created._id, { startDate: cal.day(ROOM_AVAILABILITY.from), endDate: cal.day(ROOM_AVAILABILITY.toExclusive) });
    }
  }
  log('Airlines and hotels created, with logos, photos, policies, rooms and availability.');

  // ------------------------------------------------------------------------------ 4. moderators (LOG1)
  for (const spec of ACCOUNTS.filter((a) => a.role === 'AIRLINE_MODERATOR' || a.role === 'HOTEL_MODERATOR')) {
    const providerType = spec.role === 'AIRLINE_MODERATOR' ? ProviderType.AIRLINE : ProviderType.HOTEL;
    const providerId = providerType === ProviderType.AIRLINE ? airlineIds.get(spec.manages!)! : hotelIds.get(spec.manages!)!;
    const created = await s.accounts.createModerator(adminUser, {
      name: spec.name,
      email: spec.email,
      role: spec.role as Role,
      moderatorAssignment: { providerType, providerId },
      temporaryPassword: options.password,
    });
    // The evaluator logs in with the known password: no forced change at first login (the flow itself is shown live with NEW-MOD).
    await getModel(db, 'User').updateOne({ _id: created.id }, { $set: { mustChangePassword: false } });
    users.set(spec.key, { id: created.id, email: spec.email, role: spec.role as Role, moderatorAssignment: { providerType, providerId } });
    names.set(spec.key, spec.name);
    ids[spec.key] = created.id;
  }
  const moderatorOf = (airlineKey: string) => user(ACCOUNTS.find((a) => a.manages === airlineKey)!.key);

  // ---------------------------------------------------------------------------------------- 5. flights
  const flightIds = new Map<string, string>();
  const createFlight = async (spec: FlightSpec, departs = spec.departs) => {
    const fromZone = zones.airports.get(spec.from)!;
    const toZone = zones.airports.get(spec.to)!;
    const departureLocal = `${cal.day(spec.day)}T${departs}`;
    const arrivalUtc = new Date(localToUtc(departureLocal, fromZone).getTime() + spec.durationMinutes * 60_000);
    const flight = await s.flights.create(airlineIds.get(spec.airline)!, {
      flightNumber: spec.flightNumber,
      departureAirport: spec.from,
      arrivalAirport: spec.to,
      departureLocal,
      arrivalLocal: utcToLocal(arrivalUtc, toZone),
    });
    const id = String((flight as { _id: unknown })._id);
    for (const cabin of spec.cabins) await s.flights.addCabin(id, moderatorOf(spec.airline), { ...cabin });
    flightIds.set(spec.key, id);
    ids[spec.key] = id;
    return id;
  };
  for (const spec of FLIGHTS) await createFlight(spec);
  log(`Flights F1 to F11 created (${FLIGHTS.length}).`);

  // ------------------------------------------------------------------------------- booking helpers
  let documentCounter = 1000;
  const pay = async (type: BookingType, bookingId: string, owner: AuthUser, method: 'pm_card_visa' | 'pm_card_chargeDeclined') => {
    await s.payments.acceptPolicies(type, bookingId, owner.id, { accepted: true });
    let payment: { id: string; status: string };
    try {
      payment = await s.payments.createPayment(owner.id, { bookingType: type, bookingId, paymentMethodId: method });
    } catch (error) {
      throw stripeFailure(error);
    }
    if (method === 'pm_card_chargeDeclined') {
      if (payment.status !== PaymentStatus.FAILED) throw new EvalSeedError(`Stripe should have declined pm_card_chargeDeclined, but the payment is ${payment.status}.`);
      return payment.id;
    }
    const synced = await s.payments.syncPaymentFromStripe(payment.id).catch((error: unknown) => {
      throw stripeFailure(error);
    });
    if (synced.status !== PaymentStatus.SUCCEEDED) {
      throw new EvalSeedError(`Stripe did not confirm the test payment for ${type} booking ${bookingId} (Stripe status: ${synced.stripeStatus ?? 'unknown'}).`);
    }
    return payment.id;
  };

  const flightCabinId = async (flightId: string, cabinClass: CabinClass) => {
    const flight = await getModel(db, 'Flight').findById(flightId).lean<{ cabins: { _id: Types.ObjectId; cabinClass: CabinClass }[] }>();
    return String(flight!.cabins.find((c) => c.cabinClass === cabinClass)!._id);
  };
  const holdFlight = async (ownerKey: string, flightKey: string) => {
    const owner = user(ownerKey);
    const flightId = flightIds.get(flightKey)!;
    const hold = await s.flightBookings.hold(owner.id, {
      tripType: TripType.ONE_WAY,
      segments: [{ flightId, cabinId: await flightCabinId(flightId, CabinClass.ECONOMY) }],
      passengerCounts: { adults: 1, children: 0, infants: 0 },
    });
    await s.flightBookings.addPassengers(owner.id, {
      bookingId: hold.id,
      passengers: [{ type: PassengerType.ADULT, fullName: names.get(ownerKey)!, dateOfBirth: '1991-04-12', documentNumber: `EV${documentCounter++}`, extraBags: [] }],
    });
    return hold.id;
  };
  const bookFlight = async (ownerKey: string, flightKey: string) => {
    const bookingId = await holdFlight(ownerKey, flightKey);
    await pay(BookingType.FLIGHT, bookingId, user(ownerKey), 'pm_card_visa');
    return bookingId;
  };
  const holdHotel = async (ownerKey: string, hotelKey: HotelKey, roomKey: string, checkIn: string, checkOut: string) => {
    const booking = await s.hotelBookings.create(user(ownerKey).id, {
      hotelId: hotelIds.get(hotelKey)!,
      checkIn,
      checkOut,
      rooms: [{ roomId: roomIds.get(roomKey)!, adults: 1, childrenAges: [] }],
    });
    return String((booking as { _id: unknown })._id);
  };
  const bookHotel = async (ownerKey: string, hotelKey: HotelKey, roomKey: string, checkIn: string, checkOut: string) => {
    const bookingId = await holdHotel(ownerKey, hotelKey, roomKey, checkIn, checkOut);
    await pay(BookingType.HOTEL, bookingId, user(ownerKey), 'pm_card_visa');
    return bookingId;
  };

  /** History (A-70): move a paid, confirmed stay into the past and mark it Completed, as the completion job would. */
  const moveStayToPast = async (bookingId: string, checkIn: string) => {
    const booking = await raw('hotel_bookings').findOne({ _id: new Types.ObjectId(bookingId) });
    const shiftDays = EvalCalendar.between(localDateOf(booking!.checkIn as Date, 'UTC'), checkIn);
    const shift = (d: Date) => new Date(d.getTime() + shiftDays * 86_400_000);
    await raw('room_nights').updateMany({ bookingId: booking!._id }, [{ $set: { date: { $dateAdd: { startDate: '$date', unit: 'day', amount: shiftDays } } } }]);
    const checkOut = shift(booking!.checkOut as Date);
    await raw('hotel_bookings').updateOne(
      { _id: booking!._id },
      {
        $set: {
          checkIn: shift(booking!.checkIn as Date),
          checkOut,
          status: BookingStatus.COMPLETED,
          completedAt: new Date(checkOut.getTime() + 13 * 3_600_000),
          createdAt: shift(booking!.createdAt as Date),
          confirmedAt: shift(booking!.confirmedAt as Date),
          expiresAt: shift(booking!.expiresAt as Date),
        },
      },
    );
  };

  /** Ages a pending hold past its 10 minutes, then lets the real jobs expire it and cancel its PaymentIntent. */
  const ageHold = async (collection: 'flight_bookings' | 'hotel_bookings', bookingId: string) => {
    const now = Date.now();
    await raw(collection).updateOne(
      { _id: new Types.ObjectId(bookingId), status: BookingStatus.PENDING_PAYMENT },
      { $set: { createdAt: new Date(now - 25 * 60_000), expiresAt: new Date(now - 15 * 60_000) } },
    );
  };

  // ------------------------------------------------------- 6. history stays on H1: HB1 and the RV1 stays
  // Each is booked for the night D+1 (paid for real), then moved into the past before the next one.
  const historyStay = async (ownerKey: string, roomKey: string, pastCheckIn: string) => {
    const bookingId = await bookHotel(ownerKey, 'H1', roomKey, cal.day(1), cal.day(2));
    await moveStayToPast(bookingId, pastCheckIn);
    return bookingId;
  };
  ids.HB1 = await historyStay('U1', 'R7', cal.past(2));
  const rv1Bookings: string[] = [];
  const rv1Reviews: string[] = [];
  for (const [i, reviewer] of RV1_REVIEWERS.entries()) {
    const checkIn = cal.past(6 + i * 3);
    const bookingId = await historyStay(reviewer, RV1_ROOMS[i % RV1_ROOMS.length], checkIn);
    rv1Bookings.push(bookingId);
    const review = await s.reviews.create(bookingId, user(reviewer), {
      rating: RV1_RATINGS[i],
      text: ['Great Nile view and friendly staff.', 'Spotless room, excellent breakfast.', 'Good location, a bit noisy at night.', 'Loved the rooftop pool.', 'Comfortable bed and quick check-in.', 'The air conditioning was weak.', 'Perfect for a short city stay.', 'Helpful concierge, would return.', 'Average value for the price.', 'Wonderful sunset from the balcony.', 'Clean, quiet and close to downtown.'][i],
    });
    const reviewId = String((review as { _id: unknown })._id);
    rv1Reviews.push(reviewId);
    await raw('reviews').updateOne({ _id: new Types.ObjectId(reviewId) }, { $set: { createdAt: new Date(`${cal.past(4 + i * 3)}T15:00:00Z`), updatedAt: new Date(`${cal.past(4 + i * 3)}T15:00:00Z`) } });
  }
  ids.RV1 = rv1Reviews;
  ids['RV1-STAYS'] = rv1Bookings;
  log('HB1 and the 11 RV1 stays booked, paid, moved into the past and reviewed (11 reviews on H1).');

  // ------------------------------------------------------------------------- 7. F6 and FB6 (history)
  ids.FB6 = await bookFlight('U1', 'F6');
  {
    const flightId = new Types.ObjectId(flightIds.get('F6')!);
    const flight = await raw('flights').findOne({ _id: flightId });
    const departureAt = localToUtc(`${cal.past(4)}T09:00`, zones.airports.get('CAI')!);
    const arrivalAt = new Date(departureAt.getTime() + ((flight!.arrivalAt as Date).getTime() - (flight!.departureAt as Date).getTime()));
    await raw('flights').updateOne({ _id: flightId }, { $set: { departureAt, arrivalAt, departureLocalDate: cal.past(4), status: FlightStatus.DEPARTED } });
    await raw('flight_bookings').updateOne(
      { _id: new Types.ObjectId(ids.FB6 as string) },
      {
        $set: {
          'segments.0.departureAt': departureAt,
          'segments.0.arrivalAt': arrivalAt,
          firstDepartureAt: departureAt,
          lastArrivalAt: arrivalAt,
          status: BookingStatus.COMPLETED,
          completedAt: new Date(arrivalAt.getTime() + 3_600_000),
        },
      },
    );
  }

  // ---------------------------------------------------- 8. confirmed future bookings (real payments)
  ids.FB1 = await bookFlight('U1', 'F4');
  ids.FB3 = await bookFlight('U2', 'F4');
  ids.FB4 = await bookFlight('U6', 'F9');
  ids.FB5 = await bookFlight('U2', 'F5');
  ids.HB2 = await bookHotel('U1', 'H1', 'R1', cal.day(20), cal.day(22));
  ids.HB4 = await bookHotel('U2', 'H1', 'R8', cal.day(5), cal.day(6));
  ids.HB5 = await bookHotel('U2', 'H1', 'R4', cal.day(6), cal.day(7));
  log('FB1, FB3, FB4, FB5, HB2, HB4 and HB5 paid with pm_card_visa and confirmed.');

  // F4's moderator moves its departure: passengers with Confirmed bookings (U1, U2) get a schedule-change notification.
  {
    const spec = FLIGHTS.find((f) => f.key === 'F4')!;
    const departureLocal = `${cal.day(spec.day)}T${F4_NEW_DEPARTS}`;
    const arrivalUtc = new Date(localToUtc(departureLocal, zones.airports.get(spec.from)!).getTime() + spec.durationMinutes * 60_000);
    await s.flights.update(flightIds.get('F4')!, moderatorOf('AL1'), { departureLocal, arrivalLocal: utcToLocal(arrivalUtc, zones.airports.get(spec.to)!) });
  }

  // ------------------------------------------------- 9. cancelled history: FB2 (on F7) and HB6, real refunds
  ids.FB2 = await bookFlight('U1', 'F7');
  {
    const quote = await s.flightBookings.cancelForUser(user('U1').id, ids.FB2 as string, { confirm: false });
    await s.flightBookings.cancelForUser(user('U1').id, ids.FB2 as string, { confirm: true, expectedRefundAmount: quote.refundAmount, expectedRefundPercent: quote.refundPercent });
  }
  ids.HB6 = await bookHotel('U1', 'H1', 'R2', cal.day(12), cal.day(13));
  {
    const preview = (await s.payments.cancelHotel(user('U1').id, ids.HB6 as string, { confirm: false })) as { cancellation: { refundAmount: number; refundPercent: number } };
    await s.payments.cancelHotel(user('U1').id, ids.HB6 as string, {
      confirm: true,
      expectedRefundAmount: preview.cancellation.refundAmount,
      expectedRefundPercent: preview.cancellation.refundPercent,
    });
  }
  log('FB2 and HB6 cancelled with real Stripe refunds.');

  // -------------------------------------------------- 10. R5's block (audit ROOM_DATES_BLOCKED, by M3)
  await s.availability.update(hotelIds.get('H1')!, roomIds.get('R5')!, { action: AvailabilityAction.BLOCK, startDate: cal.day(R5_BLOCK.from), endDate: cal.day(R5_BLOCK.toExclusive) }, user('M3'));

  // -------------------------------------- 11. expired holds: FB7 (U2, F3) and HB3 (T12, R3), declined card
  ids.FB7 = await holdFlight('U2', 'F3');
  ids['FB7-PAYMENT'] = await pay(BookingType.FLIGHT, ids.FB7 as string, user('U2'), 'pm_card_chargeDeclined');
  ids.HB3 = await holdHotel('T12', 'H1', 'R3', cal.day(14), cal.day(15));
  ids['HB3-PAYMENT'] = await pay(BookingType.HOTEL, ids.HB3 as string, user('T12'), 'pm_card_chargeDeclined');
  await ageHold('flight_bookings', ids.FB7 as string);
  await ageHold('hotel_bookings', ids.HB3 as string);
  await s.flightBookings.expireExpiredHolds();
  await s.hotelBookings.expireExpiredHolds();
  await s.payments.cancelExpiredPaymentIntents();
  log('FB7 and HB3 expired by the real jobs: inventory released, PaymentIntents cancelled in Stripe.');

  // ---------------------------------------------------------------------------------- 12. itineraries
  const itin = async (ownerKey: string, title: string, startDay: number, cities: string[], visibility = Visibility.PRIVATE) => {
    const owner = user(ownerKey);
    const created = await s.itineraries.create(owner, { title, countries: [MAIN_CITY.countryCode], startDate: cal.day(startDay) });
    let view = created;
    for (const [i, cityId] of cities.entries()) {
      view = await s.itineraries.addDay(owner, created._id, { cityId, notes: i === 0 ? `Arrive and settle in. Notes for day ${i + 1}.` : `Plans for day ${i + 1}.` });
    }
    if (visibility === Visibility.PUBLIC) view = await s.itineraries.update(owner, created._id, { visibility: Visibility.PUBLIC });
    return view;
  };
  const C = MAIN_CITY.cityId;
  const L = SECOND_CITY.cityId;
  {
    const owner = user('U1');
    const i1 = await itin('U1', 'Cairo and Luxor highlights', 5, [C, C, L, L]);
    const activities = ['Egyptian Museum visit', 'Khan el-Khalili bazaar', 'Karnak Temple at sunrise', 'Valley of the Kings'];
    for (const [i, day] of i1.days.entries()) await s.itineraries.addActivity(owner, i1._id, day._id, { name: activities[i], description: 'Booked with a local guide.', time: '09:00' });
    ids.I1 = i1._id;

    let i2 = await itin('U1', 'Nile journey: Cairo to Luxor', 15, [C, C, C, L, L]);
    const pictures = [img.columns, img.nileSunset, img.dunes, img.skyline, img.columns];
    for (const [i, day] of i2.days.entries()) {
      i2 = await s.itineraries.addActivity(owner, i2._id, day._id, { name: `Nile day ${i + 1}`, description: 'Sightseeing along the river.', time: '10:00', cost: { amount: 300, currency: 'EGP' } });
      const activityId = i2.days[i].activities[0]._id;
      await s.itineraries.addActivityImage(owner, activityId, i % 2 === 0 ? img.uploadFile(img.jpeg(pictures[i]), `nile-day-${i + 1}.jpg`) : img.uploadFile(img.png(pictures[i]), `nile-day-${i + 1}.png`));
      await s.itineraries.addBudget(owner, i2._id, day._id, { category: BudgetCategory.FOOD, amount: 400, currency: 'EGP', description: 'Meals' });
    }
    await s.itineraries.addBudget(owner, i2._id, i2.days[0]._id, { category: BudgetCategory.ACCOMMODATION, amount: 1500, currency: 'EGP', description: 'Hotel' });
    await s.itineraries.addTransportCost(owner, i2._id, { mode: 'Train', fromCityId: C, toCityId: L, amount: 600, currency: 'EGP', dayId: i2.days[3]._id });
    await s.itineraries.update(owner, i2._id, { visibility: Visibility.PUBLIC });
    ids.I2 = i2._id;

    const i3 = await itin('U1', 'Sixty days across Egypt (disposable)', 40, Array.from({ length: 60 }, () => C), Visibility.PUBLIC);
    ids.I3 = i3._id;
    ids.I3c = (await s.itineraries.clone(user('U2'), i3._id))._id;

    // I4: exactly food 500, accommodation 2,000, local transport 300, one 700 activity and 1,000 intercity transport = 4,500 EGP.
    const i4 = await itin('U1', 'Weekend budget plan', 25, [C, L]);
    await s.itineraries.addBudget(owner, i4._id, i4.days[0]._id, { category: BudgetCategory.FOOD, amount: 500, currency: 'EGP' });
    await s.itineraries.addBudget(owner, i4._id, i4.days[0]._id, { category: BudgetCategory.ACCOMMODATION, amount: 2000, currency: 'EGP' });
    await s.itineraries.addBudget(owner, i4._id, i4.days[0]._id, { category: BudgetCategory.IN_CITY_TRANSPORT, amount: 300, currency: 'EGP' });
    await s.itineraries.addActivity(owner, i4._id, i4.days[1]._id, { name: 'Hot-air balloon ride', cost: { amount: 700, currency: 'EGP' } });
    await s.itineraries.addTransportCost(owner, i4._id, { mode: 'Train', fromCityId: C, toCityId: L, amount: 1000, currency: 'EGP', dayId: i4.days[1]._id });
    ids.I4 = i4._id;

    // I5: food 1,000 EGP and one activity costing 50 USD (ITN-S05: conversion to EGP with the cached rates).
    const i5 = await itin('U1', 'Mixed currency test', 30, [C]);
    await s.itineraries.addBudget(owner, i5._id, i5.days[0]._id, { category: BudgetCategory.FOOD, amount: 1000, currency: 'EGP' });
    await s.itineraries.addActivity(owner, i5._id, i5.days[0]._id, { name: 'Felucca ride', cost: { amount: 50, currency: 'USD' } });
    ids.I5 = i5._id;
  }
  ids.I6 = (await itin('U5', 'Old Cairo walking day', 35, [C], Visibility.PUBLIC))._id;
  ids.I7 = (await itin('U2', 'Cairo food weekend', 36, [C, C], Visibility.PUBLIC))._id;
  log('Itineraries I1 to I7 and the clone I3c created.');

  // ----------------------------------------------------------------------------------------- 13. blog
  const post = async (authorKey: string, title: string, body: string, tags: string[], status: PostStatus, images: { paint: img.Painter; name: string }[] = []) => {
    const author = user(authorKey);
    const created = await s.posts.create(author, { title, body, tags, status });
    const id = String(created._id);
    for (const image of images) {
      await s.posts.addImage(id, author, image.name.endsWith('.png') ? img.uploadFile(img.png(image.paint), image.name) : img.uploadFile(img.jpeg(image.paint), image.name));
    }
    return id;
  };
  const backdatePost = (postId: string, date: string) =>
    raw('posts').updateOne({ _id: new Types.ObjectId(postId) }, { $set: { publishedAt: new Date(`${date}T10:00:00Z`), createdAt: new Date(`${date}T09:00:00Z`) } });

  ids.P1 = await post('U1', 'Packing list for Egypt (draft)', 'Light clothes, a hat, sunscreen and comfortable shoes. Still deciding on the camera.', ['packing', 'egypt'], PostStatus.DRAFT, [{ paint: img.dunes, name: 'packing.jpg' }]);
  ids.P2 = await post('U1', 'Sunset on the Nile', 'We took a felucca at five and watched the sun go down behind the West Bank. Bring a jacket: the river gets cold after dark.', ['egypt', 'nile'], PostStatus.PUBLISHED, [
    { paint: img.nileSunset, name: 'nile-sunset.jpg' },
    { paint: img.columns, name: 'temple-columns.png' },
  ]);
  await backdatePost(ids.P2, cal.past(10));
  ids.C1 = (await s.comments.create(ids.P2, user('U2'), 'Beautiful! Which boat company did you use?'))._id;
  await s.likes.like(ids.P2, user('U2'));
  ids.L1 = `${ids.P2}:${user('U2').id}`;
  ids.C2 = (await s.comments.create(ids.P2, user('U5'), 'We did the same trip last spring, highly recommended.'))._id;
  ids.P3 = await post('U2', 'Three days in Cairo on a budget', 'Metro passes, koshary for lunch and free museums on some days. Cairo is easier on the wallet than you think.', ['cairo', 'budget'], PostStatus.PUBLISHED);
  await backdatePost(ids.P3, cal.past(12));
  ids.C3 = (await s.comments.create(ids.P3, user('T12'), 'Great tips, thank you!'))._id;

  // P4 to P14: 11 posts by different users mentioning Luxor, tag luxor; scores (likes + comments) as in SEARCH_POSTS.
  const likers = ['U1', 'U2', 'U5', 'U6', 'U7', ...ACCOUNTS.filter((a) => a.key.startsWith('T')).map((a) => a.key)];
  for (const [i, spec] of SEARCH_POSTS.entries()) {
    const id = await post(spec.author, `Luxor tips ${i + 1}: ${['the West Bank', 'Karnak by night', 'balloon rides', 'local food', 'the Nile ferry', 'museums', 'markets', 'day trips', 'sunrise spots', 'hidden tombs', 'river walks'][i]}`, `Notes from my trip to Luxor, part ${i + 1}.`, ['luxor', 'egypt'], PostStatus.PUBLISHED);
    ids[spec.key] = id;
    for (const liker of likers.filter((k) => k !== spec.author).slice(0, spec.score)) await s.likes.like(id, user(liker));
    await backdatePost(id, cal.past(14 + i * 2));
  }
  ids.P15 = await post('U5', 'My last trip notes', 'A short list of places I still want to see in Egypt.', ['egypt'], PostStatus.PUBLISHED);
  await backdatePost(ids.P15, cal.past(8));
  ids['U6-POST'] = await post('U6', 'Why I love Riyadh to Dubai hops', 'Short flights, easy connections.', ['travel'], PostStatus.PUBLISHED);
  await backdatePost(ids['U6-POST'] as string, cal.past(9));
  log('Posts P1 to P15, comments C1 to C3 and the likes created.');

  // ---------------------------------------------------------------------- 14. reports and moderation
  const report = async (reporterKey: string, targetType: ContentType, targetId: string, reason: string) =>
    (await s.reports.create(user(reporterKey), { targetType, targetId, reason }))._id;
  ids.REP1 = await report('T05', ContentType.POST, ids.P5 as string, 'Looks like an advertisement, not a travel story.');
  ids.REP2 = await report('T06', ContentType.COMMENT, ids.C2 as string, 'Off-topic comment.');
  ids.REP3 = await report('T07', ContentType.REVIEW, rv1Reviews[1], 'This review does not describe a real stay.');
  ids.REP4 = await report('T08', ContentType.ITINERARY, ids.I7 as string, 'Copied from another site.');

  // U3: suspended by the admin (ACC-16, audit ACCOUNT_SUSPENDED).
  await s.accounts.changeStatus(adminUser, user('U3').id, AccountStatus.SUSPENDED);

  // -------------------------------------------------------------------------------------- 15. FX1
  try {
    await s.exchangeRates.getRates();
  } catch (error) {
    warnings.push(`FX1: the exchange rates could not be fetched (${error instanceof Error ? error.message : String(error)}). Run re-apply with --item=FX1 later.`);
  }

  const newModeratorPassword = temporaryPassword();
  await raw(META_COLLECTION).insertOne({ _id: 'seed' as unknown as Types.ObjectId, d: cal.d, seededAt: new Date(), ids, newModeratorPassword });
  log('Seed finished.');
  return { d: cal.d, ids, newModeratorPassword, warnings };
}

/** Turns a Stripe failure into a clear message (for example a test account that rejects EGP). */
function stripeFailure(error: unknown): EvalSeedError {
  const response = (error as { response?: { code?: string; message?: string } }).response;
  const message = response?.message ?? (error instanceof Error ? error.message : String(error));
  const currencyHint = /currenc/i.test(message)
    ? ` Stripe seems to reject the currency: check that your Stripe test account accepts ${PLATFORM_CURRENCY} (the platform currency, A-67).`
    : '';
  return new EvalSeedError(`Stripe refused a test payment: ${message}.${currencyHint} The seed stopped; run the reset script after fixing it.`);
}

export const EVAL_ROLE_LABEL: Record<string, string> = {
  ADMIN: 'Admin',
  USER: 'Traveller',
  AIRLINE_MODERATOR: 'Airline moderator',
  HOTEL_MODERATOR: 'Hotel moderator',
};

export { BookingType, ContentType, Role };
