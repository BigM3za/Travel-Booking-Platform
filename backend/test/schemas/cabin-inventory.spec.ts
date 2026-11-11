// Owner: Member 3. FLT-22, FLT-23, FLT-26, FLT-05: tests for CabinInventoryService
// (docs/contracts/cabin-inventory.md). Runs on an in-memory MongoDB; Atlas is never touched.
import { Model, Types } from 'mongoose';
import { CabinClass, FlightStatus } from '../../src/common/enums';
import { CabinInventoryService } from '../../src/flights/cabin-inventory.service';
import { Flight, FlightSchema } from '../../src/flights/schemas/flight.schema';
import { InMemoryMongo, startInMemoryMongo } from '../utils/in-memory-mongo';

let mongo: InMemoryMongo;
let flightModel: Model<Flight>;
let inventory: CabinInventoryService;

beforeAll(async () => {
  mongo = await startInMemoryMongo();
  flightModel = mongo.connection.model('Flight', FlightSchema) as unknown as Model<Flight>;
  await flightModel.createCollection();
  inventory = new CabinInventoryService(flightModel);
});

afterAll(async () => {
  await mongo?.stop();
});

let counter = 0;
/** A flight departing in 7 days with one Economy cabin of `seats` seats. */
async function makeFlight(overrides: Record<string, unknown> = {}, seats = 5) {
  counter += 1;
  const departureAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const flight = await flightModel.create({
    airlineId: new Types.ObjectId(),
    flightNumber: `MS${100 + counter}`,
    departureAirport: 'CAI',
    arrivalAirport: 'DXB',
    departureAt,
    arrivalAt: new Date(departureAt.getTime() + 4 * 60 * 60 * 1000),
    departureLocalDate: departureAt.toISOString().slice(0, 10),
    cabins: [
      { cabinClass: CabinClass.ECONOMY, seatsTotal: seats, seatsAvailable: seats, price: 200, freeBags: 1, maxBagKg: 23 },
    ],
    ...overrides,
  });
  return { flightId: String(flight._id), cabinId: String(flight.cabins[0]._id) };
}

async function cabinOf(flightId: string) {
  const f = await flightModel.findById(flightId).lean();
  return f!.cabins[0];
}

async function expectHttp(promise: Promise<unknown>, status: number, code: string) {
  const err: any = await promise.then(
    () => null,
    (e) => e,
  );
  expect(err).not.toBeNull();
  expect(err.getStatus()).toBe(status);
  expect(err.getResponse()).toMatchObject({ code });
}

function expectInvariant(c: { seatsTotal: number; seatsAvailable: number; seatsHeld: number; seatsBooked: number }) {
  expect(c.seatsAvailable + c.seatsHeld + c.seatsBooked).toBe(c.seatsTotal);
}

describe('hold (FLT-22)', () => {
  it('lets exactly 5 of 20 parallel holds succeed on a 5-seat cabin and never oversells', async () => {
    const { flightId, cabinId } = await makeFlight();
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => inventory.hold(flightId, cabinId, 1)));

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(rejected).toHaveLength(15);
    expect(rejected.every((r) => r.reason.getStatus() === 409 && r.reason.getResponse().code === 'NOT_ENOUGH_SEATS')).toBe(true);

    const cabin = await cabinOf(flightId);
    expect(cabin).toMatchObject({ seatsTotal: 5, seatsAvailable: 0, seatsHeld: 5, seatsBooked: 0 });
    expectInvariant(cabin);
  });

  it('refuses a hold bigger than the seats left (409 NOT_ENOUGH_SEATS) and changes nothing', async () => {
    const { flightId, cabinId } = await makeFlight({}, 3);
    await expectHttp(inventory.hold(flightId, cabinId, 4), 409, 'NOT_ENOUGH_SEATS');
    expect(await cabinOf(flightId)).toMatchObject({ seatsAvailable: 3, seatsHeld: 0 });
  });

  it('answers 404 for an unknown flight and for an unknown cabin', async () => {
    const { flightId } = await makeFlight();
    await expectHttp(inventory.hold(String(new Types.ObjectId()), String(new Types.ObjectId()), 1), 404, 'FLIGHT_NOT_FOUND');
    await expectHttp(inventory.hold(flightId, String(new Types.ObjectId()), 1), 404, 'CABIN_NOT_FOUND');
  });

  it('answers 409 FLIGHT_NOT_BOOKABLE for a cancelled flight and for one that already departed (FLT-30)', async () => {
    const cancelled = await makeFlight({ status: FlightStatus.CANCELLED });
    await expectHttp(inventory.hold(cancelled.flightId, cancelled.cabinId, 1), 409, 'FLIGHT_NOT_BOOKABLE');

    const past = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const departed = await makeFlight({
      departureAt: past,
      arrivalAt: new Date(past.getTime() + 60 * 60 * 1000),
      departureLocalDate: past.toISOString().slice(0, 10),
    });
    await expectHttp(inventory.hold(departed.flightId, departed.cabinId, 1), 409, 'FLIGHT_NOT_BOOKABLE');
  });
});

describe('confirm, release and cancelBooked (FLT-23, FLT-22, FLT-26)', () => {
  it('moves seats available -> held -> booked -> available and keeps the invariant at every step', async () => {
    const { flightId, cabinId } = await makeFlight({}, 10);

    await inventory.hold(flightId, cabinId, 3);
    let c = await cabinOf(flightId);
    expect(c).toMatchObject({ seatsAvailable: 7, seatsHeld: 3, seatsBooked: 0 });
    expectInvariant(c);

    await inventory.confirm(flightId, cabinId, 2);
    c = await cabinOf(flightId);
    expect(c).toMatchObject({ seatsAvailable: 7, seatsHeld: 1, seatsBooked: 2 });
    expectInvariant(c);

    await inventory.release(flightId, cabinId, 1);
    c = await cabinOf(flightId);
    expect(c).toMatchObject({ seatsAvailable: 8, seatsHeld: 0, seatsBooked: 2 });
    expectInvariant(c);

    await inventory.cancelBooked(flightId, cabinId, 2);
    c = await cabinOf(flightId);
    expect(c).toMatchObject({ seatsAvailable: 10, seatsHeld: 0, seatsBooked: 0 });
    expectInvariant(c);
  });

  it('refuses to confirm, release or cancel more seats than the source counter holds (409 INVENTORY_CONFLICT)', async () => {
    const { flightId, cabinId } = await makeFlight({}, 5);
    await inventory.hold(flightId, cabinId, 1);
    await expectHttp(inventory.confirm(flightId, cabinId, 2), 409, 'INVENTORY_CONFLICT');
    await expectHttp(inventory.release(flightId, cabinId, 2), 409, 'INVENTORY_CONFLICT');
    await expectHttp(inventory.cancelBooked(flightId, cabinId, 1), 409, 'INVENTORY_CONFLICT');
    const c = await cabinOf(flightId);
    expect(c).toMatchObject({ seatsAvailable: 4, seatsHeld: 1, seatsBooked: 0 });
    expectInvariant(c);
  });
});

describe('changeCapacity (FLT-05)', () => {
  it('raises capacity and keeps the invariant', async () => {
    const { flightId, cabinId } = await makeFlight({}, 5);
    await inventory.changeCapacity(flightId, cabinId, 3);
    const c = await cabinOf(flightId);
    expect(c).toMatchObject({ seatsTotal: 8, seatsAvailable: 8 });
    expectInvariant(c);
  });

  it('lowers capacity down to the seats already held or booked, but not below (409 SEATS_BELOW_BOOKED)', async () => {
    const { flightId, cabinId } = await makeFlight({}, 5);
    await inventory.hold(flightId, cabinId, 3); // 2 available, 3 held

    await inventory.changeCapacity(flightId, cabinId, -1); // allowed: 4 total, 1 available
    let c = await cabinOf(flightId);
    expect(c).toMatchObject({ seatsTotal: 4, seatsAvailable: 1, seatsHeld: 3 });
    expectInvariant(c);

    await expectHttp(inventory.changeCapacity(flightId, cabinId, -2), 409, 'SEATS_BELOW_BOOKED');
    c = await cabinOf(flightId);
    expect(c).toMatchObject({ seatsTotal: 4, seatsAvailable: 1, seatsHeld: 3 });
  });

  it('keeps at least 1 seat in a cabin', async () => {
    const { flightId, cabinId } = await makeFlight({}, 3);
    await expectHttp(inventory.changeCapacity(flightId, cabinId, -3), 409, 'SEATS_BELOW_BOOKED');
    expect((await cabinOf(flightId)).seatsTotal).toBe(3);
  });

  it('only edits Scheduled flights (409 FLIGHT_NOT_EDITABLE) and answers 404 for unknown ids', async () => {
    const cancelled = await makeFlight({ status: FlightStatus.CANCELLED });
    await expectHttp(inventory.changeCapacity(cancelled.flightId, cancelled.cabinId, 1), 409, 'FLIGHT_NOT_EDITABLE');
    await expectHttp(inventory.changeCapacity(String(new Types.ObjectId()), String(new Types.ObjectId()), 1), 404, 'FLIGHT_NOT_FOUND');
    const { flightId } = await makeFlight();
    await expectHttp(inventory.changeCapacity(flightId, String(new Types.ObjectId()), 1), 404, 'CABIN_NOT_FOUND');
  });
});
