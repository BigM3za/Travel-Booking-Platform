// Owner: Member 3. FLT-30, A-38: the Departed job.
import { Model, Types } from 'mongoose';
import { CabinClass, FlightStatus } from '../../src/common/enums';
import { FlightStatusJob } from '../../src/flights/flight-status.job';
import { Flight, FlightSchema } from '../../src/flights/schemas/flight.schema';
import { InMemoryMongo, startInMemoryMongo } from '../utils/in-memory-mongo';

let mongo: InMemoryMongo;
let flightModel: Model<Flight>;
let job: FlightStatusJob;
let counter = 0;

beforeAll(async () => {
  mongo = await startInMemoryMongo();
  flightModel = mongo.connection.model('Flight', FlightSchema) as unknown as Model<Flight>;
  await flightModel.createCollection();
  job = new FlightStatusJob(flightModel);
});

afterAll(async () => {
  await mongo?.stop();
});

async function makeFlight(hoursFromNow: number, status: FlightStatus = FlightStatus.SCHEDULED) {
  counter += 1;
  const departureAt = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
  const flight = await flightModel.create({
    airlineId: new Types.ObjectId(),
    flightNumber: `DJ${counter}`,
    departureAirport: 'CAI',
    arrivalAirport: 'DXB',
    departureAt,
    arrivalAt: new Date(departureAt.getTime() + 4 * 60 * 60 * 1000),
    departureLocalDate: departureAt.toISOString().slice(0, 10),
    status,
    cabins: [{ cabinClass: CabinClass.ECONOMY, seatsTotal: 5, seatsAvailable: 5, price: 200, freeBags: 1, maxBagKg: 23 }],
  });
  return String(flight._id);
}

const statusOf = async (id: string) => (await flightModel.findById(id).lean())!.status;

describe('Departed job (FLT-30)', () => {
  it('marks Scheduled flights whose departure has passed as Departed, and leaves future flights alone', async () => {
    const past = await makeFlight(-2);
    const future = await makeFlight(5);

    const changed = await job.markDeparted();

    expect(changed).toBeGreaterThanOrEqual(1);
    expect(await statusOf(past)).toBe(FlightStatus.DEPARTED);
    expect(await statusOf(future)).toBe(FlightStatus.SCHEDULED);
  });

  it('never changes a Cancelled flight, even if its departure has passed', async () => {
    const cancelled = await makeFlight(-3, FlightStatus.CANCELLED);
    await job.markDeparted();
    expect(await statusOf(cancelled)).toBe(FlightStatus.CANCELLED);
  });

  it('is safe to run twice: the second run changes nothing', async () => {
    await makeFlight(-1);
    await job.markDeparted();
    expect(await job.markDeparted()).toBe(0);
  });

  it('uses the given time: a flight departs only when "now" reaches its departure', async () => {
    const id = await makeFlight(10);
    await job.markDeparted(new Date(Date.now() + 9 * 60 * 60 * 1000));
    expect(await statusOf(id)).toBe(FlightStatus.SCHEDULED);
    await job.markDeparted(new Date(Date.now() + 11 * 60 * 60 * 1000));
    expect(await statusOf(id)).toBe(FlightStatus.DEPARTED);
  });
});
