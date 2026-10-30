// Verifies the data model (docs/data-model.md): every index builds, the uniqueness and concurrency
// indexes reject what they must, and the schema-level rules hold.
import { Model, Types } from 'mongoose';
import { canTransition, BookingStatus, CabinClass, ContentType, PostStatus, ProviderType, Role, RoomNightKind, TripType } from '../../src/common/enums';
import { roundMoney, toMinorUnits } from '../../src/common/money';
import { InMemoryMongo, startInMemoryMongo } from '../utils/in-memory-mongo';
import { ALL_SCHEMAS } from '../../src/database/schema-registry';

const DUPLICATE_KEY = 11000;

let mongo: InMemoryMongo;
const models: Record<string, Model<any>> = {};
const m = (name: string) => models[name];

beforeAll(async () => {
  mongo = await startInMemoryMongo();
  for (const [name, schema] of Object.entries(ALL_SCHEMAS)) {
    models[name] = mongo.connection.model(name, schema) as unknown as Model<any>;
  }
});

afterAll(async () => {
  await mongo?.stop();
});

async function expectDuplicate(promise: Promise<unknown>) {
  await expect(promise).rejects.toMatchObject({ code: DUPLICATE_KEY });
}

async function expectInvalid(doc: { validate(): Promise<void> }, path: string) {
  await expect(doc.validate()).rejects.toMatchObject({ errors: { [path]: expect.anything() } });
}

function flightDoc(overrides: Record<string, unknown> = {}) {
  return {
    airlineId: new Types.ObjectId(),
    flightNumber: 'MS777',
    departureAirport: 'CAI',
    arrivalAirport: 'DXB',
    departureAt: new Date('2026-12-01T08:00:00Z'),
    arrivalAt: new Date('2026-12-01T12:00:00Z'),
    departureLocalDate: '2026-12-01',
    cabins: [
      { cabinClass: CabinClass.ECONOMY, seatsTotal: 5, seatsAvailable: 5, price: 200, freeBags: 1, maxBagKg: 23 },
    ],
    ...overrides,
  };
}

describe('indexes', () => {
  it('builds every index of every collection', async () => {
    for (const model of Object.values(models)) {
      await model.createCollection();
      await expect(model.syncIndexes()).resolves.toBeDefined();
    }
    expect(Object.keys(models)).toHaveLength(26);
  });
});

describe('uniqueness indexes', () => {
  it('rejects a second user with the same email in another case (ACC-01)', async () => {
    await m('User').create({ name: 'A', email: 'traveller@example.com', passwordHash: 'x' });
    await expectDuplicate(m('User').create({ name: 'B', email: 'Traveller@Example.COM', passwordHash: 'x' }));
  });

  it('rejects a second like by the same user on the same post (BLG-06)', async () => {
    const like = { postId: new Types.ObjectId(), userId: new Types.ObjectId() };
    await m('Like').create(like);
    await expectDuplicate(m('Like').create(like));
  });

  it('rejects a second report of the same item by the same user (GEN-09)', async () => {
    const report = { reporterId: new Types.ObjectId(), targetType: ContentType.REVIEW, targetId: new Types.ObjectId() };
    await m('Report').create({ ...report, reason: 'spam' });
    await expectDuplicate(m('Report').create({ ...report, reason: 'again' }));
  });

  it('rejects a second claim on the same room-night (HTL-18, A-45)', async () => {
    const night = { hotelId: new Types.ObjectId(), roomId: new Types.ObjectId(), date: new Date('2026-12-24T00:00:00Z') };
    await m('RoomNight').create({ ...night, kind: RoomNightKind.BLOCKED, blockId: new Types.ObjectId() });
    await expectDuplicate(
      m('RoomNight').create({
        ...night,
        kind: RoomNightKind.HELD,
        bookingId: new Types.ObjectId(),
        expiresAt: new Date('2026-12-01T00:10:00Z'),
      }),
    );
  });

  it('rejects a second review for the same reservation (HTL-23)', async () => {
    const review = { bookingId: new Types.ObjectId(), hotelId: new Types.ObjectId(), userId: new Types.ObjectId() };
    await m('Review').create({ ...review, rating: 5 });
    await expectDuplicate(m('Review').create({ ...review, rating: 4 }));
  });

  it('rejects a duplicate flight number for an airline on the same local date (FLT-03, A-23)', async () => {
    const airlineId = new Types.ObjectId();
    await m('Flight').create(flightDoc({ airlineId }));
    await expectDuplicate(m('Flight').create(flightDoc({ airlineId, departureAt: new Date('2026-12-01T20:00:00Z'), arrivalAt: new Date('2026-12-02T00:00:00Z') })));
    await expect(m('Flight').create(flightDoc({ airlineId, departureLocalDate: '2026-12-02' }))).resolves.toBeDefined();
  });

  it('allows many bookings without a reference but no two with the same reference (FLT-23)', async () => {
    const booking = () => ({
      userId: new Types.ObjectId(),
      hotelId: new Types.ObjectId(),
      hotelName: 'Nile View',
      cityId: 'cairo',
      checkIn: new Date('2026-12-10T00:00:00Z'),
      checkOut: new Date('2026-12-12T00:00:00Z'),
      nights: 2,
      rooms: [{ roomId: new Types.ObjectId(), roomName: '101', roomType: 'Double', maxOccupancy: 2, pricePerNight: 100, adults: 2, subtotal: 200 }],
      total: 200,
      policySnapshot: { checkInTime: '14:00', checkOutTime: '12:00' },
      expiresAt: new Date(),
    });
    await m('HotelBooking').create(booking());
    await m('HotelBooking').create(booking());
    await m('HotelBooking').create({ ...booking(), reference: 'HB-ABC123' });
    await expectDuplicate(m('HotelBooking').create({ ...booking(), reference: 'HB-ABC123' }));
  });
});

describe('schema rules', () => {
  it('requires exactly one matching provider assignment for moderators only (ACC-13)', async () => {
    const base = { name: 'M', passwordHash: 'x' };
    await expectInvalid(new (m('User'))({ ...base, email: 'm1@x.com', role: Role.AIRLINE_MODERATOR }), 'moderatorAssignment');
    await expectInvalid(
      new (m('User'))({
        ...base,
        email: 'm2@x.com',
        role: Role.AIRLINE_MODERATOR,
        moderatorAssignment: { providerType: ProviderType.HOTEL, providerId: new Types.ObjectId() },
      }),
      'moderatorAssignment',
    );
    await expectInvalid(
      new (m('User'))({
        ...base,
        email: 'u@x.com',
        moderatorAssignment: { providerType: ProviderType.HOTEL, providerId: new Types.ObjectId() },
      }),
      'moderatorAssignment',
    );
    const ok = new (m('User'))({
      ...base,
      email: 'm3@x.com',
      role: Role.HOTEL_MODERATOR,
      moderatorAssignment: { providerType: ProviderType.HOTEL, providerId: new Types.ObjectId() },
    });
    await expect(ok.validate()).resolves.toBeUndefined();
  });

  it('enforces the flight rules and the seat invariant (FLT-03, FLT-04)', async () => {
    const Flight = m('Flight');
    await expectInvalid(new Flight(flightDoc({ arrivalAirport: 'CAI' })), 'arrivalAirport');
    await expectInvalid(new Flight(flightDoc({ arrivalAt: new Date('2026-12-01T07:00:00Z') })), 'arrivalAt');
    const economy = { cabinClass: CabinClass.ECONOMY, seatsTotal: 5, seatsAvailable: 5, price: 200, freeBags: 1, maxBagKg: 23 };
    await expectInvalid(new Flight(flightDoc({ cabins: [economy, economy] })), 'cabins');
    await expectInvalid(new Flight(flightDoc({ cabins: [{ ...economy, seatsAvailable: 4 }] })), 'cabins.0.seatsTotal');
  });

  it('rejects more infants than adults (FLT-12)', async () => {
    const booking = new (m('FlightBooking'))({
      userId: new Types.ObjectId(),
      tripType: TripType.ONE_WAY,
      segments: [],
      passengerCounts: { adults: 1, children: 0, infants: 2 },
      seatCount: 1,
      pricing: { fareTotal: 240, total: 240 },
      policySnapshot: {},
      expiresAt: new Date(),
      firstDepartureAt: new Date(),
      lastArrivalAt: new Date(),
    });
    await expectInvalid(booking, 'passengerCounts.infants');
  });

  it("rejects a room whose guests exceed its occupancy and a stay that doesn't move forward (HTL-16)", async () => {
    const booking = new (m('HotelBooking'))({
      userId: new Types.ObjectId(),
      hotelId: new Types.ObjectId(),
      hotelName: 'Nile View',
      cityId: 'cairo',
      checkIn: new Date('2026-12-12T00:00:00Z'),
      checkOut: new Date('2026-12-12T00:00:00Z'),
      nights: 1,
      rooms: [{ roomId: new Types.ObjectId(), roomName: '101', roomType: 'Double', maxOccupancy: 2, pricePerNight: 100, adults: 2, childrenAges: [5], subtotal: 100 }],
      total: 100,
      policySnapshot: { checkInTime: '14:00', checkOutTime: '12:00' },
      expiresAt: new Date(),
    });
    await expectInvalid(booking, 'rooms.0');
    await expectInvalid(booking, 'checkOut');
  });

  it('rejects overlapping availability ranges (HTL-04)', async () => {
    const room = new (m('Room'))({
      hotelId: new Types.ObjectId(),
      name: '101',
      type: 'Double',
      beds: 1,
      maxOccupancy: 2,
      pricePerNight: 100,
      availabilityRanges: [
        { startDate: new Date('2026-12-01'), endDate: new Date('2026-12-10') },
        { startDate: new Date('2026-12-09'), endDate: new Date('2026-12-20') },
      ],
    });
    await expectInvalid(room, 'availabilityRanges');
  });

  it('derives dayCount and cityIds, caps days at 60 and ties transport costs to a day (ITN-05, ITN-16, A-44)', async () => {
    const Itinerary = m('Itinerary');
    const base = { ownerId: new Types.ObjectId(), title: 'Egypt and the Gulf', countries: ['EG', 'AE'], startDate: new Date('2026-12-01') };
    const it = new Itinerary({ ...base, days: [{ cityId: 'cairo' }, { cityId: 'cairo' }, { cityId: 'dubai' }] });
    await it.validate();
    expect(it.dayCount).toBe(3);
    expect(it.cityIds).toEqual(['cairo', 'dubai']);

    const tooLong = new Itinerary({ ...base, days: Array.from({ length: 61 }, () => ({ cityId: 'cairo' })) });
    await expectInvalid(tooLong, 'days');

    const orphan = new Itinerary({
      ...base,
      days: [{ cityId: 'cairo' }],
      transportCosts: [{ mode: 'Train', fromCityId: 'cairo', toCityId: 'dubai', amount: 50, currency: 'USD', dayId: new Types.ObjectId() }],
    });
    await expectInvalid(orphan, 'transportCosts.0.dayId');
    await expectInvalid(new Itinerary({ ...base, countries: [] }), 'countries');
  });

  it('normalizes tags and allows at most 5 (BLG-08)', async () => {
    const Post = m('Post');
    const post = new Post({ authorId: new Types.ObjectId(), title: 'T', body: 'B', tags: [' Cairo ', 'cairo', 'Food'], status: PostStatus.DRAFT });
    expect(post.tags).toEqual(['cairo', 'food']);
    await expectInvalid(new Post({ authorId: new Types.ObjectId(), title: 'T', body: 'B', tags: ['a', 'b', 'c', 'd', 'e', 'f'] }), 'tags');
  });

  it('allows only the GEN-11 booking transitions', () => {
    expect(canTransition(BookingStatus.PENDING_PAYMENT, BookingStatus.CONFIRMED)).toBe(true);
    expect(canTransition(BookingStatus.PENDING_PAYMENT, BookingStatus.EXPIRED)).toBe(true);
    expect(canTransition(BookingStatus.CONFIRMED, BookingStatus.CANCELLED)).toBe(true);
    expect(canTransition(BookingStatus.CONFIRMED, BookingStatus.COMPLETED)).toBe(true);
    expect(canTransition(BookingStatus.PENDING_PAYMENT, BookingStatus.CANCELLED)).toBe(false);
    expect(canTransition(BookingStatus.EXPIRED, BookingStatus.CONFIRMED)).toBe(false);
    expect(canTransition(BookingStatus.COMPLETED, BookingStatus.CANCELLED)).toBe(false);
  });

  it('rounds money to cents (A-42)', () => {
    expect(roundMoney(199.99 * 0.1)).toBe(20);
    expect(roundMoney(1.005)).toBe(1.01);
    expect(toMinorUnits(123.45)).toBe(12345);
  });
});

describe('concurrency guards', () => {
  it('lets exactly 5 of 20 parallel holds succeed on a 5-seat cabin (FLT-22, cabin-inventory contract)', async () => {
    const Flight = m('Flight');
    const flight = await Flight.create(flightDoc({ flightNumber: 'MS100' }));
    const cabinId = flight.cabins[0]._id;

    // The contract's hold operation: one atomic conditional update, never read-then-write.
    const hold = () =>
      Flight.findOneAndUpdate(
        { _id: flight._id, cabins: { $elemMatch: { _id: cabinId, seatsAvailable: { $gte: 1 } } } },
        { $inc: { 'cabins.$.seatsAvailable': -1, 'cabins.$.seatsHeld': 1 } },
        { returnDocument: 'after' },
      );
    const results = await Promise.all(Array.from({ length: 20 }, hold));

    expect(results.filter((r) => r !== null)).toHaveLength(5);
    const after = await Flight.findById(flight._id).lean<any>();
    expect(after.cabins[0]).toMatchObject({ seatsTotal: 5, seatsAvailable: 0, seatsHeld: 5, seatsBooked: 0 });
  });

  it('lets only one of two parallel multi-room transactions claim the same nights (HTL-18, room-availability contract)', async () => {
    const RoomNight = m('RoomNight');
    const hotelId = new Types.ObjectId();
    const roomA = new Types.ObjectId();
    const roomB = new Types.ObjectId();
    const nights = [new Date('2027-01-10T00:00:00Z'), new Date('2027-01-11T00:00:00Z')];
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    // Each "reservation" holds rooms A and B for both nights in one transaction: all or nothing.
    const reserve = async () => {
      const bookingId = new Types.ObjectId();
      const session = await mongo.connection.startSession();
      try {
        await session.withTransaction(async () => {
          const docs = [roomA, roomB].flatMap((roomId) =>
            nights.map((date) => ({ hotelId, roomId, date, kind: RoomNightKind.HELD, bookingId, expiresAt })),
          );
          await RoomNight.insertMany(docs, { session, ordered: true });
        });
        return bookingId;
      } catch {
        return null;
      } finally {
        await session.endSession();
      }
    };

    const results = await Promise.all([reserve(), reserve()]);
    const winners = results.filter((r) => r !== null);
    expect(winners).toHaveLength(1);
    const claimed = await RoomNight.find({ hotelId }).lean<any[]>();
    expect(claimed).toHaveLength(4);
    expect(claimed.every((n) => n.bookingId.equals(winners[0]))).toBe(true);
  });
});
