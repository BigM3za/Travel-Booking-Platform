// The seed (ACC-18, GEN-12, A-52) on an in-memory replica set: correct data, original IDs, safe reruns.
import { Model } from 'mongoose';
import { FlightStatus, ProviderType, Role } from '../../src/common/enums';
import { verifyPassword } from '../../src/common/security/password';
import { getModel } from '../../src/database/schema-registry';
import referenceJson from '../../src/seed/data/reference-data.json';
import { DEMO_HOTELS, DEMO_ROUTES, DEMO_USERS, FLIGHT_DAYS_AHEAD } from '../../src/seed/demo-data';
import { runSeed } from '../../src/seed/seed';
import { assertSeedConfirmed, assertSeedPassword, describeTarget, SeedRefusedError } from '../../src/seed/seed-guard';
import { InMemoryMongo, startInMemoryMongo } from '../utils/in-memory-mongo';

const PASSWORD = 'Demo2026pass';
const NOW = new Date('2026-11-01T10:00:00Z');
const ROOMS = DEMO_HOTELS.reduce((n, h) => n + h.rooms.length, 0);

describe('seed guard (CLAUDE.md: only the Team Leader seeds, never by accident)', () => {
  it('refuses without --confirm, or with the wrong database name', () => {
    expect(() => assertSeedConfirmed([], 'travel_booking')).toThrow(SeedRefusedError);
    expect(() => assertSeedConfirmed(['--confirm=test'], 'travel_booking')).toThrow(/does not match/);
    expect(() => assertSeedConfirmed(['--confirm'], 'travel_booking')).toThrow(SeedRefusedError);
    expect(() => assertSeedConfirmed(['--confirm=travel_booking'], 'travel_booking')).not.toThrow();
    expect(() => assertSeedConfirmed(['--confirm', 'travel_booking'], 'travel_booking')).not.toThrow();
  });

  it('refuses a missing or weak SEED_PASSWORD (ACC-01)', () => {
    expect(() => assertSeedPassword(undefined)).toThrow(/SEED_PASSWORD/);
    expect(() => assertSeedPassword('short1')).toThrow(/ACC-01/);
    expect(() => assertSeedPassword('lettersonly')).toThrow(/ACC-01/);
    expect(() => assertSeedPassword(PASSWORD)).not.toThrow();
  });

  it('shows only the host, never the credentials', () => {
    const shown = describeTarget('mongodb+srv://member:s3cret@cluster0.abcde.mongodb.net/travel_booking?retryWrites=true');
    expect(shown).toBe('cluster0.abcde.mongodb.net');
    expect(shown).not.toContain('s3cret');
  });
});

describe('runSeed', () => {
  let mongo: InMemoryMongo;
  const model = (name: Parameters<typeof getModel>[1]): Model<any> => getModel(mongo.connection, name);

  beforeAll(async () => {
    mongo = await startInMemoryMongo();
    await runSeed(mongo.connection, { password: PASSWORD, now: NOW });
  });

  afterAll(async () => {
    await mongo?.stop();
  });

  it('GEN-12, A-43: seeds the reference data with the original identifiers unchanged', async () => {
    const countries = await model('Country').find().lean<any[]>();
    expect(countries.map((c) => c._id).sort()).toEqual(referenceJson.countries.map((c) => c.code).sort());
    const airports = await model('Airport').find().lean<any[]>();
    expect(airports.map((a) => a._id).sort()).toEqual(referenceJson.airports.map((a) => a.iata_code).sort());
    const cities = await model('City').find().lean<any[]>();
    expect(cities.map((c) => c._id).sort()).toEqual(referenceJson.cities.map((c) => c.city_id).sort());
    const attractions = await model('Attraction').find().lean<any[]>();
    expect(attractions.map((a) => a._id).sort()).toEqual(referenceJson.attractions.map((a) => a.attraction_id).sort());
    expect(await model('Currency').countDocuments()).toBe(7);
  });

  it('A-01, A-02: gives every airport and city an IANA time zone', async () => {
    expect(await model('Airport').findById('CAI').lean()).toMatchObject({ iataCode: 'CAI', cityId: 'cairo', timezone: 'Africa/Cairo' });
    expect(await model('Airport').countDocuments({ timezone: { $exists: false } })).toBe(0);
    expect(await model('City').findById('new_york').lean()).toMatchObject({ timezone: 'America/New_York' });
  });

  it('ACC-18, ACC-13: seeds admins, users and one moderator per provider with a valid assignment', async () => {
    const User = model('User');
    expect(await User.countDocuments()).toBe(DEMO_USERS.length);
    expect(await User.countDocuments({ role: Role.ADMIN })).toBe(2);

    const spxModerator = await User.findOne({ email: 'mod.spx@travel.test' }).lean<any>();
    const spx = await model('Airline').findOne({ code: 'SPX' }).lean<any>();
    expect(spxModerator.moderatorAssignment).toEqual({ providerType: ProviderType.AIRLINE, providerId: spx._id });

    const hotelModerator = await User.findOne({ email: 'mod.palm-creek@travel.test' }).lean<any>();
    const palm = await model('Hotel').findOne({ name: 'Palm Creek Suites' }).lean<any>();
    expect(hotelModerator.moderatorAssignment.providerId).toEqual(palm._id);

    const admin = await User.findOne({ email: 'admin1@travel.test' }).select('+passwordHash').lean<any>();
    expect(admin.passwordHash).not.toBe(PASSWORD);
    await expect(verifyPassword(PASSWORD, admin.passwordHash)).resolves.toBe(true);
  });

  it('seeds the demo airlines, hotels and rooms, all bookable for 180 days', async () => {
    expect(await model('Airline').countDocuments()).toBe(3);
    expect(await model('Hotel').countDocuments()).toBe(DEMO_HOTELS.length);
    expect(await model('Room').countDocuments()).toBe(ROOMS);
    const room = await model('Room').findOne({ name: '101' }).lean<any>();
    expect(room.availabilityRanges).toHaveLength(1);
    expect(room.availabilityRanges[0].startDate).toEqual(new Date('2026-11-01T00:00:00Z'));
    expect(room.availabilityRanges[0].endDate).toEqual(new Date('2027-04-30T00:00:00Z'));
  });

  it('seeds Scheduled flights every day for the next 60 days, in UTC from local times', async () => {
    const Flight = model('Flight');
    expect(await Flight.countDocuments()).toBe(DEMO_ROUTES.length * FLIGHT_DAYS_AHEAD);
    expect(await Flight.countDocuments({ status: { $ne: FlightStatus.SCHEDULED } })).toBe(0);

    // Cairo is UTC+2 in November: 08:00 local is 06:00 UTC.
    const first = await Flight.findOne({ flightNumber: 'SPX101', departureLocalDate: '2026-11-02' }).lean<any>();
    expect(first.departureAt).toEqual(new Date('2026-11-02T06:00:00Z'));
    expect(first.arrivalAt).toEqual(new Date('2026-11-02T09:30:00Z'));
    expect(await Flight.exists({ flightNumber: 'SPX101', departureLocalDate: '2026-12-31' })).not.toBeNull();
    expect(await Flight.exists({ flightNumber: 'SPX101', departureLocalDate: '2027-01-01' })).toBeNull();

    const demo = await Flight.findOne({ flightNumber: 'SPX105' }).lean<any>();
    expect(demo.cabins).toHaveLength(1);
    expect(demo.cabins[0]).toMatchObject({ seatsTotal: 5, seatsAvailable: 5, seatsHeld: 0, seatsBooked: 0 });
  });

  it('is safe to rerun: nothing is duplicated and existing seat counters are kept', async () => {
    const Flight = model('Flight');
    const held = await Flight.findOneAndUpdate(
      { flightNumber: 'SPX105', departureLocalDate: '2026-11-05' },
      { $inc: { 'cabins.0.seatsAvailable': -2, 'cabins.0.seatsHeld': 2 } },
      { returnDocument: 'after' },
    ).lean<any>();
    expect(held.cabins[0].seatsHeld).toBe(2);

    const summary = await runSeed(mongo.connection, { password: 'Another1pass', now: NOW });
    expect(summary.users).toEqual({ created: 0, existing: DEMO_USERS.length });
    expect(summary.flights).toEqual({ created: 0, existing: DEMO_ROUTES.length * FLIGHT_DAYS_AHEAD });
    expect(summary.rooms).toEqual({ created: 0, existing: ROOMS });
    expect(summary.roomRangesExtended).toBe(0);

    const after = await Flight.findById(held._id).lean<any>();
    expect(after.cabins[0]).toMatchObject({ seatsAvailable: 3, seatsHeld: 2 });
    // Passwords are not reset by a rerun with another SEED_PASSWORD.
    const admin = await model('User').findOne({ email: 'admin1@travel.test' }).select('+passwordHash').lean<any>();
    await expect(verifyPassword(PASSWORD, admin.passwordHash)).resolves.toBe(true);
  });

  it('extends the windows on a later rerun: only the new days are added, and rooms stay bookable', async () => {
    const later = new Date(NOW.getTime() + 10 * 24 * 60 * 60 * 1000);
    const summary = await runSeed(mongo.connection, { password: PASSWORD, now: later });
    expect(summary.flights.created).toBe(DEMO_ROUTES.length * 10);

    const Flight = model('Flight');
    const total = await Flight.countDocuments();
    expect(total).toBe(DEMO_ROUTES.length * (FLIGHT_DAYS_AHEAD + 10));
    const distinctKeys = await Flight.aggregate([
      { $group: { _id: { a: '$airlineId', n: '$flightNumber', d: '$departureLocalDate' } } },
      { $count: 'n' },
    ]);
    expect(distinctKeys[0].n).toBe(total);

    expect(summary.roomRangesExtended).toBe(ROOMS);
    const room = await model('Room').findOne({ name: '101' }).lean<any>();
    expect(room.availabilityRanges).toHaveLength(2);
    expect(room.availabilityRanges[1]).toMatchObject({
      startDate: new Date('2027-04-30T00:00:00Z'),
      endDate: new Date('2027-05-10T00:00:00Z'),
    });
  });
});
