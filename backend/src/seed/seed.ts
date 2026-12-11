// Owner: Member 1. ACC-18, GEN-12, A-52. Loads the reference data and the demo catalogue.
//
// Safe to rerun, and never destructive:
//  - it never deletes or drops anything;
//  - the official reference data is refreshed from the official file with $set on every run, so new
//    official rows are added and official values win;
//  - demo documents are inserted with $setOnInsert on their natural key, so existing documents
//    (seat counters, bookings, passwords, moderators' edits) are never overwritten;
//  - flights are created for the next 60 days, so a later rerun only adds the missing days;
//  - each seeded room's availability is extended to today + 180 days.
import { Connection, Model, Types } from 'mongoose';
import { PLATFORM_CURRENCY } from '../common/constants';
import { FlightStatus, ProviderType, Role } from '../common/enums';
import { hashPassword } from '../common/security/password';
import { addDays, dateOnlyToUtc, localToUtc, todayIn } from '../common/time';
import { ALL_SCHEMAS, getModel, ModelName } from '../database/schema-registry';
import {
  DEMO_AIRLINES,
  DEMO_HOTELS,
  DEMO_ROUTES,
  DEMO_USERS,
  DemoUser,
  FLIGHT_DAYS_AHEAD,
  ROOM_AVAILABILITY_DAYS_AHEAD,
} from './demo-data';
import { buildReferenceData, CreatedTotal, seedReferenceData, timezoneMaps } from './reference-data.seed';

export interface SeedOptions {
  /** Password for every demo account (from SEED_PASSWORD). */
  password: string;
  /** "Now" for the seeded date windows; injectable for tests. */
  now?: Date;
  log?: (message: string) => void;
}

export interface CreatedExisting {
  created: number;
  existing: number;
}

export interface SeedSummary {
  referenceData: Record<string, CreatedTotal>;
  users: CreatedExisting;
  airlines: CreatedExisting;
  hotels: CreatedExisting;
  rooms: CreatedExisting;
  roomRangesExtended: number;
  flights: CreatedExisting;
}

/**
 * Validates a document against its schema (including the pre-validate hooks), then inserts it only if
 * no document matches `key`. Returns the stored document's _id and whether it was created.
 */
/** The IANA zone of an official airport or city; the demo data may only use official ones. */
function zoneOf(zones: Map<string, string>, id: string, what: string): string {
  const zone = zones.get(id);
  if (!zone) throw new Error(`Seed data error: unknown ${what} "${id}" (not in the official reference data).`);
  return zone;
}

async function insertIfMissing(
  model: Model<any>,
  key: Record<string, unknown>,
  data: Record<string, unknown>,
  now: Date,
): Promise<{ _id: Types.ObjectId; created: boolean }> {
  const doc = new model(data);
  await doc.validate();
  const res = await model.updateOne(
    key,
    { $setOnInsert: { ...doc.toObject(), createdAt: now, updatedAt: now } },
    { upsert: true, timestamps: false },
  );
  if (res.upsertedId) return { _id: res.upsertedId as Types.ObjectId, created: true };
  const existing = await model.findOne(key).select('_id').lean<{ _id: Types.ObjectId }>();
  return { _id: existing!._id, created: false };
}

async function seedAirlines(connection: Connection, now: Date) {
  const Airline = getModel(connection, 'Airline');
  const ids = new Map<string, Types.ObjectId>();
  const counts: CreatedExisting = { created: 0, existing: 0 };
  for (const a of DEMO_AIRLINES) {
    const { _id, created } = await insertIfMissing(
      Airline,
      { code: a.code },
      {
        code: a.code,
        name: a.name,
        baggagePolicy: a.baggagePolicy,
        cancellationPolicy: { tiers: a.cancellationTiers, updatedAt: now },
        isActive: true,
      },
      now,
    );
    ids.set(a.code, _id);
    counts[created ? 'created' : 'existing']++;
  }
  return { ids, counts };
}

async function seedHotels(connection: Connection, cityZones: Map<string, string>, now: Date) {
  const Hotel = getModel(connection, 'Hotel');
  const Room = getModel(connection, 'Room');
  const ids = new Map<string, Types.ObjectId>();
  const hotels: CreatedExisting = { created: 0, existing: 0 };
  const rooms: CreatedExisting = { created: 0, existing: 0 };
  let roomRangesExtended = 0;

  for (const h of DEMO_HOTELS) {
    const { _id: hotelId, created } = await insertIfMissing(
      Hotel,
      { name: h.name, cityId: h.cityId },
      {
        name: h.name,
        address: h.address,
        cityId: h.cityId,
        countryCode: h.countryCode,
        description: h.description,
        starClass: h.starClass,
        amenities: h.amenities,
        policies: { checkInTime: h.checkInTime, checkOutTime: h.checkOutTime, cancellationTiers: h.cancellationTiers },
        isActive: true,
      },
      now,
    );
    ids.set(h.key, hotelId);
    hotels[created ? 'created' : 'existing']++;

    // A-24: rooms are bookable only inside their availability ranges: today .. today + 180 days.
    const localToday = todayIn(zoneOf(cityZones, h.cityId, 'city'), now);
    const today = dateOnlyToUtc(localToday);
    const until = dateOnlyToUtc(addDays(localToday, ROOM_AVAILABILITY_DAYS_AHEAD));

    for (const r of h.rooms) {
      const { _id: roomId, created: roomCreated } = await insertIfMissing(
        Room,
        { hotelId, name: r.name },
        { hotelId, ...r, availabilityRanges: [{ startDate: today, endDate: until }], isActive: true },
        now,
      );
      rooms[roomCreated ? 'created' : 'existing']++;
      if (!roomCreated && (await extendAvailability(Room, roomId, today, until))) roomRangesExtended++;
    }
  }
  return { ids, hotels, rooms, roomRangesExtended };
}

/** Appends a non-overlapping range so the room stays bookable until `until`. */
async function extendAvailability(Room: Model<any>, roomId: Types.ObjectId, today: Date, until: Date): Promise<boolean> {
  const room = await Room.findById(roomId).select('availabilityRanges').lean<{ availabilityRanges: { endDate: Date }[] }>();
  const lastEnd = room!.availabilityRanges.reduce<Date | null>(
    (max, r) => (max === null || r.endDate > max ? r.endDate : max),
    null,
  );
  if (lastEnd !== null && lastEnd >= until) return false;
  const start = lastEnd === null || lastEnd < today ? today : lastEnd;
  await Room.updateOne({ _id: roomId }, { $push: { availabilityRanges: { startDate: start, endDate: until } } });
  return true;
}

async function seedUsers(
  connection: Connection,
  password: string,
  now: Date,
  providers: { airlines: Map<string, Types.ObjectId>; hotels: Map<string, Types.ObjectId> },
): Promise<CreatedExisting> {
  const User = getModel(connection, 'User');
  const counts: CreatedExisting = { created: 0, existing: 0 };
  const existing = new Set(
    (await User.find({ email: { $in: DEMO_USERS.map((u) => u.email) } }).select('email').lean<{ email: string }[]>()).map(
      (u) => u.email,
    ),
  );

  for (const u of DEMO_USERS) {
    if (existing.has(u.email)) {
      counts.existing++;
      continue;
    }
    const { created } = await insertIfMissing(User, { email: u.email }, await userDocument(u, password, now, providers), now);
    counts[created ? 'created' : 'existing']++;
  }
  return counts;
}

async function userDocument(
  u: DemoUser,
  password: string,
  now: Date,
  providers: { airlines: Map<string, Types.ObjectId>; hotels: Map<string, Types.ObjectId> },
): Promise<Record<string, unknown>> {
  let moderatorAssignment: { providerType: ProviderType; providerId: Types.ObjectId } | undefined;
  if (u.manages) {
    const map = u.manages.providerType === ProviderType.AIRLINE ? providers.airlines : providers.hotels;
    const providerId = map.get(u.manages.key);
    if (!providerId) throw new Error(`Seed data error: ${u.email} manages unknown provider ${u.manages.key}`);
    moderatorAssignment = { providerType: u.manages.providerType, providerId };
  }
  return {
    email: u.email,
    name: u.name,
    role: u.role,
    passwordHash: await hashPassword(password),
    preferredCurrency: u.preferredCurrency ?? PLATFORM_CURRENCY,
    termsAcceptedAt: u.role === Role.USER ? now : undefined,
    mustChangePassword: false,
    moderatorAssignment,
  };
}

async function seedFlights(
  connection: Connection,
  airlines: Map<string, Types.ObjectId>,
  airportZones: Map<string, string>,
  now: Date,
): Promise<CreatedExisting> {
  const Flight = getModel(connection, 'Flight');
  const operations: any[] = [];

  for (const route of DEMO_ROUTES) {
    const zone = zoneOf(airportZones, route.from, 'airport');
    zoneOf(airportZones, route.to, 'airport');
    const firstLocalDay = todayIn(zone, now);
    for (let day = 1; day <= FLIGHT_DAYS_AHEAD; day++) {
      const departureLocalDate = addDays(firstLocalDay, day);
      const departureAt = localToUtc(`${departureLocalDate}T${route.departs}`, zone);
      const doc = new Flight({
        airlineId: airlines.get(route.airline),
        flightNumber: route.flightNumber,
        departureAirport: route.from,
        arrivalAirport: route.to,
        departureAt,
        arrivalAt: new Date(departureAt.getTime() + route.durationMinutes * 60_000),
        departureLocalDate,
        status: FlightStatus.SCHEDULED,
        cabins: route.cabins.map((c) => ({ ...c, seatsAvailable: c.seatsTotal, seatsHeld: 0, seatsBooked: 0 })),
      });
      await doc.validate();
      operations.push({
        updateOne: {
          // The unique flight key (FLT-03, A-23): reruns only add missing days, never duplicates.
          filter: { airlineId: doc.airlineId, flightNumber: doc.flightNumber, departureLocalDate },
          update: { $setOnInsert: { ...doc.toObject(), createdAt: now, updatedAt: now } },
          upsert: true,
        },
      });
    }
  }
  const result = await Flight.bulkWrite(operations, { ordered: false, timestamps: false });
  return { created: result.upsertedCount, existing: operations.length - result.upsertedCount };
}

export async function runSeed(connection: Connection, options: SeedOptions): Promise<SeedSummary> {
  const now = options.now ?? new Date();
  const log = options.log ?? (() => undefined);

  // Checked before anything is written: every airport needs its official time zone (A-01).
  const reference = buildReferenceData();
  const zones = timezoneMaps(reference);

  // Indexes first, so the unique keys protect the upserts below. createIndexes() only adds indexes;
  // it never drops one (unlike syncIndexes).
  for (const name of Object.keys(ALL_SCHEMAS) as ModelName[]) {
    await getModel(connection, name).createIndexes();
  }
  log('Indexes ensured for all collections.');

  const referenceData = await seedReferenceData(connection, reference);
  log(
    `Reference data (official file, values refreshed): ${Object.entries(referenceData)
      .map(([name, c]) => `${c.total} ${name} (${c.created} new)`)
      .join(', ')}.`,
  );

  const airlines = await seedAirlines(connection, now);
  const hotels = await seedHotels(connection, zones.cities, now);
  const users = await seedUsers(connection, options.password, now, { airlines: airlines.ids, hotels: hotels.ids });
  const flights = await seedFlights(connection, airlines.ids, zones.airports, now);

  const summary: SeedSummary = {
    referenceData,
    users,
    airlines: airlines.counts,
    hotels: hotels.hotels,
    rooms: hotels.rooms,
    roomRangesExtended: hotels.roomRangesExtended,
    flights,
  };
  log(`Users: ${users.created} created, ${users.existing} already there.`);
  log(`Airlines: ${summary.airlines.created} created, ${summary.airlines.existing} already there.`);
  log(`Hotels: ${summary.hotels.created} created; rooms: ${summary.rooms.created} created, ${summary.roomRangesExtended} availability ranges extended.`);
  log(`Flights (next ${FLIGHT_DAYS_AHEAD} days): ${flights.created} created, ${flights.existing} already there.`);
  return summary;
}
