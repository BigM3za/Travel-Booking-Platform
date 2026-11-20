// Owner: Member 3. ITN-26: GET /api/itineraries/:id/flights.
import { Types } from 'mongoose';
import { Role } from '../../src/common/enums';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Itinerary flights (ITN-26)', () => {
  let t: TestApp;
  let airlineId: string;
  let alice: { id: string; email: string; role: Role };
  let bob: { id: string; email: string; role: Role };
  let admin: { id: string; email: string; role: Role };

  const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

  async function makeAirport(code: string, cityId: string) {
    await t.connection.collection('airports').insertOne({
      _id: code as never,
      iataCode: code,
      name: `${code} Airport`,
      cityId,
      countryCode: 'EG',
      timezone: 'UTC',
    });
  }

  async function makeFlight(from: string, to: string, date: string, extra: Record<string, unknown> = {}) {
    const dep = new Date(`${date}T08:00:00.000Z`);
    const f = await t.connection.model('Flight').create({
      airlineId,
      flightNumber: `X${Math.floor(Math.random() * 90000) + 10000}`,
      departureAirport: from,
      arrivalAirport: to,
      departureAt: dep,
      arrivalAt: new Date(dep.getTime() + 3 * 60 * 60 * 1000),
      departureLocalDate: date,
      cabins: [{ cabinClass: 'ECONOMY', seatsTotal: 5, seatsAvailable: 5, seatsHeld: 0, seatsBooked: 0, price: 100, freeBags: 1, maxBagKg: 23 }],
      ...extra,
    });
    return String(f._id);
  }

  async function makeItinerary(owner: { id: string }, cities: string[], startDate = '2030-06-10') {
    const it = await t.connection.model('Itinerary').create({
      ownerId: new Types.ObjectId(owner.id),
      title: 'Trip',
      countries: ['EG'],
      startDate: d(startDate),
      days: cities.map((cityId) => ({ cityId })),
      dayCount: cities.length,
    });
    return String(it._id);
  }

  const get = (id: string, query: string, as = asUser(alice)) =>
    t.http.get(`/api/itineraries/${id}/flights?${query}`).set(...as);

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    const airline = await t.connection.model('Airline').create({ name: 'Itn Air', code: 'IA' });
    airlineId = String(airline._id);
    alice = { id: new Types.ObjectId().toString(), email: 'alice@test.com', role: Role.USER };
    bob = { id: new Types.ObjectId().toString(), email: 'bob@test.com', role: Role.USER };
    admin = { id: new Types.ObjectId().toString(), email: 'admin@test.com', role: Role.ADMIN };
    // Origin city "origcity": ORG. First itinerary city "destcity": DSA and DSB. "emptycity": no airport. "solocity": SOL only.
    await makeAirport('ORG', 'origcity');
    await makeAirport('DSA', 'destcity');
    await makeAirport('DSB', 'destcity');
    await makeAirport('SOL', 'solocity');
  });

  afterAll(async () => {
    await t.close();
  });

  it('searches every airport of the first day city; outbound defaults to the start date (one way)', async () => {
    const f1 = await makeFlight('ORG', 'DSA', '2030-06-10');
    await makeFlight('ORG', 'DSA', '2030-06-11'); // other date, not found
    const f2 = await makeFlight('ORG', 'DSB', '2030-06-10');
    const id = await makeItinerary(alice, ['destcity', 'destcity', 'othercity']);

    const res = await get(id, 'from=ORG').expect(200);
    expect(res.body).toMatchObject({
      itineraryId: id,
      cityId: 'destcity',
      tripType: 'ONE_WAY',
      departureDate: '2030-06-10',
      returnDate: null,
    });
    expect(res.body.destinations.map((x: { airport: { code: string } }) => x.airport.code)).toEqual(['DSA', 'DSB']);
    const ids = res.body.destinations.map((x: { outbound: { items: { _id: string }[] } }) => x.outbound.items.map((i) => i._id));
    expect(ids).toEqual([[f1], [f2]]);
    expect(res.body.destinations[0].tripType).toBe('ONE_WAY');
  });

  it('round trip: tripType=ROUND_TRIP returns on the last day date (start + days - 1)', async () => {
    const out = await makeFlight('ORG', 'DSA', '2030-07-01');
    const back = await makeFlight('DSA', 'ORG', '2030-07-03'); // 3 days from 1 Jul: last day is 3 Jul
    const id = await makeItinerary(alice, ['destcity', 'destcity', 'othercity'], '2030-07-01');

    const res = await get(id, 'from=ORG&tripType=ROUND_TRIP').expect(200);
    expect(res.body).toMatchObject({ tripType: 'ROUND_TRIP', departureDate: '2030-07-01', returnDate: '2030-07-03' });
    const ds1 = res.body.destinations.find((x: { airport: { code: string } }) => x.airport.code === 'DSA');
    expect(ds1.outbound.items.map((i: { _id: string }) => i._id)).toEqual([out]);
    expect(ds1.return.items.map((i: { _id: string }) => i._id)).toEqual([back]);
  });

  it('a returnDate alone makes a round trip; explicit dates override the defaults', async () => {
    const out = await makeFlight('ORG', 'DSA', '2030-08-05');
    const back = await makeFlight('DSA', 'ORG', '2030-08-09');
    const id = await makeItinerary(alice, ['destcity'], '2030-08-01');

    const res = await get(id, 'from=ORG&departureDate=2030-08-05&returnDate=2030-08-09').expect(200);
    expect(res.body).toMatchObject({ tripType: 'ROUND_TRIP', departureDate: '2030-08-05', returnDate: '2030-08-09' });
    const ds1 = res.body.destinations.find((x: { airport: { code: string } }) => x.airport.code === 'DSA');
    expect(ds1.outbound.items[0]._id).toBe(out);
    expect(ds1.return.items[0]._id).toBe(back);
  });

  it('applies the FLT-12/15 filters and an empty result is 200', async () => {
    await makeFlight('ORG', 'DSA', '2030-09-01');
    const id = await makeItinerary(alice, ['destcity'], '2030-09-01');
    const cheap = await get(id, 'from=ORG&maxPrice=99').expect(200);
    expect(cheap.body.destinations[0].outbound).toMatchObject({ total: 0, items: [] });
    const business = await get(id, 'from=ORG&cabinClass=BUSINESS').expect(200);
    expect(business.body.destinations[0].outbound.total).toBe(0);
    const ok = await get(id, 'from=ORG&maxPrice=100&adults=1').expect(200);
    expect(ok.body.destinations[0].outbound.total).toBe(1);
  });

  it('skips the origin airport when it is in the first day city', async () => {
    await makeFlight('DSA', 'DSB', '2030-10-01');
    const id = await makeItinerary(alice, ['destcity'], '2030-10-01');
    const res = await get(id, 'from=DSA').expect(200);
    expect(res.body.destinations.map((x: { airport: { code: string } }) => x.airport.code)).toEqual(['DSB']);
    expect(res.body.destinations[0].outbound.total).toBe(1);
  });

  it('400 when the origin is the only airport in the city, the city has no airport, or there are no days', async () => {
    const solo = await makeItinerary(alice, ['solocity']);
    expect((await get(solo, 'from=SOL').expect(400)).body.code).toBe('ORIGIN_IS_DESTINATION');
    const noAirport = await makeItinerary(alice, ['emptycity']);
    expect((await get(noAirport, 'from=ORG').expect(400)).body.code).toBe('NO_AIRPORT_IN_CITY');
    const empty = await makeItinerary(alice, []);
    expect((await get(empty, 'from=ORG').expect(400)).body.code).toBe('ITINERARY_HAS_NO_DAYS');
  });

  it('400 for bad input: missing or unknown origin, one way with returnDate, bad dates and passengers', async () => {
    const id = await makeItinerary(alice, ['destcity']);
    await get(id, '').expect(400);
    await get(id, 'from=CAIRO').expect(400);
    expect((await get(id, 'from=ZZZ').expect(400)).body.code).toBe('UNKNOWN_AIRPORT');
    expect((await get(id, 'from=ORG&tripType=ONE_WAY&returnDate=2030-06-20').expect(400)).body.code).toBe('INVALID_TRIP_TYPE');
    await get(id, 'from=ORG&tripType=SIDEWAYS').expect(400);
    expect((await get(id, 'from=ORG&departureDate=2030-02-31').expect(400)).body.code).toBe('INVALID_DATE');
    expect((await get(id, 'from=ORG&adults=1&infants=2').expect(400)).body.code).toBe('INVALID_PASSENGERS');
    await get(id, 'from=ORG&sort=bogus').expect(400);
  });

  it('owner only: another user gets 404, other roles 403, guests 401, bad id 400', async () => {
    const id = await makeItinerary(alice, ['destcity']);
    expect((await get(id, 'from=ORG', asUser(bob)).expect(404)).body.code).toBe('ITINERARY_NOT_FOUND');
    await get(String(new Types.ObjectId()), 'from=ORG').expect(404);
    await get(id, 'from=ORG', asUser(admin)).expect(403);
    await t.http.get(`/api/itineraries/${id}/flights?from=ORG`).expect(401);
    await t.http.get('/api/itineraries/not-an-id/flights?from=ORG').set(...asUser(alice)).expect(400);
  });
});