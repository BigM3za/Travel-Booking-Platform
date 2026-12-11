// Owner: Member 3. FLT-11, FLT-12 (a, c), FLT-15, FLT-30, GEN-06: GET /api/flights/search.
import { CabinClass, FlightStatus } from '../../src/common/enums';
import { localDateOf, utcToLocal } from '../../src/common/time';
import { seedReferenceData } from '../../src/seed/reference-data.seed';
import { createTestApp, TestApp } from '../utils/test-app';

describe('Flight search (FLT-11, FLT-12, FLT-15, FLT-30)', () => {
  let t: TestApp;
  let airlineId: string;
  let inactiveAirlineId: string;
  let arrCode: string;
  const tz: Record<string, string> = {};

  const at = (iso: string) => new Date(iso);

  const eco = (price: number, seats = 5, available = seats) => ({
    cabinClass: CabinClass.ECONOMY,
    seatsTotal: seats,
    seatsAvailable: available,
    seatsHeld: seats - available,
    price,
    freeBags: 1,
    maxBagKg: 23,
  });
  const biz = (price: number, seats = 4) => ({
    cabinClass: CabinClass.BUSINESS,
    seatsTotal: seats,
    seatsAvailable: seats,
    price,
    freeBags: 2,
    maxBagKg: 32,
  });

  async function makeFlight(o: {
    number: string;
    dep: Date;
    arr: Date;
    cabins: object[];
    airline?: string;
    from?: string;
    to?: string;
    status?: FlightStatus;
  }) {
    const from = o.from ?? 'CAI';
    await t.connection.model('Flight').create({
      airlineId: o.airline ?? airlineId,
      flightNumber: o.number,
      departureAirport: from,
      arrivalAirport: o.to ?? arrCode,
      departureAt: o.dep,
      arrivalAt: o.arr,
      departureLocalDate: localDateOf(o.dep, tz[from]),
      status: o.status ?? FlightStatus.SCHEDULED,
      cabins: o.cabins,
    });
  }

  const search = (qs: string) => t.http.get(`/api/flights/search?from=CAI&to=${arrCode}&${qs}`);
  const numbers = (body: { items: { flightNumber: string }[] }) => body.items.map((i) => i.flightNumber);

  beforeAll(async () => {
    t = await createTestApp();
    await seedReferenceData(t.connection);
    await t.connection.model('Flight').syncIndexes();

    const airports = await t.connection.collection('airports').find().toArray();
    for (const a of airports) tz[String(a._id)] = a.timezone as string;
    arrCode = String(airports.find((a) => String(a._id) !== 'CAI')!._id);

    airlineId = String((await t.connection.model('Airline').create({ name: 'Search Air', code: 'SA' }))._id);
    inactiveAirlineId = String(
      (await t.connection.model('Airline').create({ name: 'Closed Air', code: 'CL', isActive: false }))._id,
    );

    // Route CAI -> arrCode on 2030-06-10.
    await makeFlight({ number: 'SR1', dep: at('2030-06-10T05:00:00Z'), arr: at('2030-06-10T09:00:00Z'), cabins: [eco(300), biz(900)] }); // 240 min
    await makeFlight({ number: 'SR2', dep: at('2030-06-10T07:00:00Z'), arr: at('2030-06-10T09:00:00Z'), cabins: [eco(200)] }); // 120 min
    await makeFlight({ number: 'SR3', dep: at('2030-06-10T03:00:00Z'), arr: at('2030-06-10T09:00:00Z'), cabins: [eco(250)] }); // 360 min
    // Must never be returned:
    await makeFlight({ number: 'SR4', dep: at('2030-06-10T06:00:00Z'), arr: at('2030-06-10T09:00:00Z'), cabins: [eco(100)], status: FlightStatus.CANCELLED });
    await makeFlight({ number: 'SR5', dep: at('2030-06-10T06:30:00Z'), arr: at('2030-06-10T09:00:00Z'), cabins: [eco(100)], airline: inactiveAirlineId });
    await makeFlight({ number: 'SR6', dep: at('2030-06-10T04:00:00Z'), arr: at('2030-06-10T09:00:00Z'), cabins: [eco(100)], status: FlightStatus.DEPARTED });
    await makeFlight({ number: 'SR7', dep: at('2030-06-10T04:30:00Z'), arr: at('2030-06-10T09:00:00Z'), cabins: [eco(100, 5, 0)] }); // full
    // Late evening UTC: the LOCAL date at Cairo is the next day.
    await makeFlight({ number: 'SR8', dep: at('2030-06-10T22:30:00Z'), arr: at('2030-06-11T03:00:00Z'), cabins: [eco(150)] });
    // Own dates, so the other tests are not affected:
    await makeFlight({ number: 'SR9', dep: at('2030-06-12T05:00:00Z'), arr: at('2030-06-12T09:00:00Z'), cabins: [eco(33.33)] }); // rounding example
    await makeFlight({ number: 'SR10', dep: at('2030-06-13T05:00:00Z'), arr: at('2030-06-13T09:00:00Z'), cabins: [eco(100, 20)] }); // 20 seats
    // Return leg arrCode -> CAI on 2030-06-17.
    await makeFlight({ number: 'RR1', dep: at('2030-06-17T10:00:00Z'), arr: at('2030-06-17T14:00:00Z'), cabins: [eco(350)], from: arrCode, to: 'CAI' });
    // Scheduled but already in the past (2020).
    await makeFlight({ number: 'OLD1', dep: at('2020-01-10T10:00:00Z'), arr: at('2020-01-10T12:00:00Z'), cabins: [eco(100)] });
  });

  afterAll(async () => {
    await t.close();
  });

  it('FLT-11: finds Scheduled flights of active airlines with enough seats, without login, sorted by departure time', async () => {
    const res = await search('departureDate=2030-06-10').expect(200);
    expect(res.body.tripType).toBe('ONE_WAY');
    expect(res.body).not.toHaveProperty('return');
    expect(numbers(res.body.outbound)).toEqual(['SR3', 'SR1', 'SR2']);
    expect(res.body.outbound).toMatchObject({ page: 1, limit: 10, total: 3, totalPages: 1 });
  });

  it('GEN-06: each result has UTC and local times, duration, airline, cabins and the cheapest price', async () => {
    const res = await search('departureDate=2030-06-10&sort=price').expect(200);
    const sr1 = res.body.outbound.items.find((i: { flightNumber: string }) => i.flightNumber === 'SR1');
    expect(sr1).toMatchObject({
      durationMinutes: 240,
      fromPrice: 300,
      currency: 'EGP',
      airline: { name: 'Search Air', code: 'SA', logoUrl: null },
      departure: { at: '2030-06-10T05:00:00.000Z', local: utcToLocal(at('2030-06-10T05:00:00Z'), tz['CAI']), airport: { code: 'CAI' } },
      arrival: { at: '2030-06-10T09:00:00.000Z', local: utcToLocal(at('2030-06-10T09:00:00Z'), tz[arrCode]), airport: { code: arrCode } },
    });
    expect(sr1.cabins.map((c: { cabinClass: string; totalPrice: number }) => [c.cabinClass, c.totalPrice])).toEqual([
      ['ECONOMY', 300],
      ['BUSINESS', 900],
    ]);
    expect(sr1.cabins[0]).toMatchObject({ pricePerSeat: 300, seatsRemaining: 5, baggage: { freeBags: 1, maxBagKg: 23 } });
  });

  it('FLT-11: uses the LOCAL date at the departure airport', async () => {
    const localDate = localDateOf(at('2030-06-10T22:30:00Z'), tz['CAI']);
    expect(localDate).not.toBe('2030-06-10');
    const res = await search(`departureDate=${localDate}`).expect(200);
    expect(numbers(res.body.outbound)).toEqual(['SR8']);
  });

  it('FLT-30 / ACC-15: never returns Cancelled, Departed, deactivated-airline, full or past flights', async () => {
    const res = await search('departureDate=2030-06-10').expect(200);
    for (const hidden of ['SR4', 'SR5', 'SR6', 'SR7']) expect(numbers(res.body.outbound)).not.toContain(hidden);
    const old = await search('departureDate=2020-01-10').expect(200);
    expect(old.body.outbound.items).toEqual([]);
  });

  it('FLT-12b: seats needed are adults + children; infants take no seat and pay 10%', async () => {
    // 5 adults + 5 infants need only 5 seats: SR2 (5 seats, EGP 200) still qualifies.
    const ok = await search('departureDate=2030-06-10&adults=5&infants=5&sort=price').expect(200);
    const sr2 = ok.body.outbound.items.find((i: { flightNumber: string }) => i.flightNumber === 'SR2');
    expect(sr2.fromPrice).toBe(1100); // 5 x 200 + 5 x 20
    // 3 adults + 3 children need 6 seats: nothing has 6.
    const none = await search('departureDate=2030-06-10&adults=3&children=3').expect(200);
    expect(none.body.outbound.items).toEqual([]);
    // 2 adults + 2 children need 4 seats: SR1 business (4 seats) qualifies.
    const four = await search('departureDate=2030-06-10&adults=2&children=2&cabinClass=BUSINESS').expect(200);
    expect(numbers(four.body.outbound)).toEqual(['SR1']);
  });

  it('A-42: each infant fare is rounded first, so search matches the booking (fare 33.33, 2 adults, 2 infants = 73.32)', async () => {
    const res = await search('departureDate=2030-06-12&adults=2&infants=2').expect(200);
    expect(numbers(res.body.outbound)).toEqual(['SR9']);
    // Rounding the whole party once would give 73.33; the booking charges 66.66 + 2 x 3.33 = 73.32.
    expect(res.body.outbound.items[0].fromPrice).toBe(73.32);
    expect(res.body.outbound.items[0].cabins[0].totalPrice).toBe(73.32);
  });

  it('FLT-11: there is no maximum number of passengers (10 adults on a flight with 20 free seats)', async () => {
    const res = await search('departureDate=2030-06-13&adults=10').expect(200);
    expect(numbers(res.body.outbound)).toEqual(['SR10']);
    expect(res.body.outbound.items[0].fromPrice).toBe(1000);
    const withInfants = await search('departureDate=2030-06-13&adults=10&infants=10').expect(200);
    expect(withInfants.body.outbound.items[0].fromPrice).toBe(1100); // 10 x 100 + 10 x 10
    const tooMany = await search('departureDate=2030-06-13&adults=21').expect(200);
    expect(tooMany.body.outbound.items).toEqual([]);
  });

  it('FLT-12c: filters by cabin class and shows only that cabin', async () => {
    const res = await search('departureDate=2030-06-10&cabinClass=BUSINESS').expect(200);
    expect(numbers(res.body.outbound)).toEqual(['SR1']);
    expect(res.body.outbound.items[0].cabins.map((c: { cabinClass: string }) => c.cabinClass)).toEqual(['BUSINESS']);
  });

  it('FLT-15: the price filter is inclusive and keeps the other criteria', async () => {
    const both = await search('departureDate=2030-06-10&minPrice=200&maxPrice=250&sort=price').expect(200);
    expect(numbers(both.body.outbound)).toEqual(['SR2', 'SR3']);
    const narrow = await search('departureDate=2030-06-10&minPrice=201&maxPrice=250').expect(200);
    expect(numbers(narrow.body.outbound)).toEqual(['SR3']);
    const combined = await search('departureDate=2030-06-10&cabinClass=BUSINESS&maxPrice=500').expect(200);
    expect(combined.body.outbound.items).toEqual([]);
  });

  it('FLT-15: minPrice greater than maxPrice is a 400 INVALID_PRICE_RANGE', async () => {
    const res = await search('departureDate=2030-06-10&minPrice=500&maxPrice=100').expect(400);
    expect(res.body.code).toBe('INVALID_PRICE_RANGE');
  });

  it('FLT-15 / GEN-05: sorts with the shared sort syntax (price, -price, duration, -duration, departure, -departure)', async () => {
    const price = await search('departureDate=2030-06-10&sort=price').expect(200);
    expect(numbers(price.body.outbound)).toEqual(['SR2', 'SR3', 'SR1']);
    const priceDesc = await search('departureDate=2030-06-10&sort=-price').expect(200);
    expect(numbers(priceDesc.body.outbound)).toEqual(['SR1', 'SR3', 'SR2']);
    const duration = await search('departureDate=2030-06-10&sort=duration').expect(200);
    expect(numbers(duration.body.outbound)).toEqual(['SR2', 'SR1', 'SR3']);
    const durationDesc = await search('departureDate=2030-06-10&sort=-duration').expect(200);
    expect(numbers(durationDesc.body.outbound)).toEqual(['SR3', 'SR1', 'SR2']);
    const departure = await search('departureDate=2030-06-10&sort=departure').expect(200);
    expect(numbers(departure.body.outbound)).toEqual(['SR3', 'SR1', 'SR2']);
    const departureDesc = await search('departureDate=2030-06-10&sort=-departure').expect(200);
    expect(numbers(departureDesc.body.outbound)).toEqual(['SR2', 'SR1', 'SR3']);
  });

  it('GEN-05: an unknown sort field is a 400 INVALID_SORT, and the old "order" parameter no longer exists', async () => {
    for (const bad of ['sort=cheapest', 'sort=-cheapest', 'sort=flightNumber']) {
      const res = await search(`departureDate=2030-06-10&${bad}`).expect(400);
      expect(res.body.code).toBe('INVALID_SORT');
    }
    await search('departureDate=2030-06-10&sort=price&order=desc').expect(400);
  });

  it('GEN-05: paginates with page and limit (default 10, max 50)', async () => {
    const res = await search('departureDate=2030-06-10&limit=2&page=2').expect(200);
    expect(numbers(res.body.outbound)).toEqual(['SR2']);
    expect(res.body.outbound).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
    const tooBig = await search('departureDate=2030-06-10&limit=51').expect(400);
    expect(tooBig.body.code).toBe('VALIDATION_FAILED');
    await search('departureDate=2030-06-10&page=0').expect(400);
  });

  it('FLT-12a: a round trip returns outbound and return lists', async () => {
    const res = await search('departureDate=2030-06-10&returnDate=2030-06-17').expect(200);
    expect(res.body.tripType).toBe('ROUND_TRIP');
    expect(numbers(res.body.outbound)).toEqual(['SR3', 'SR1', 'SR2']);
    expect(numbers(res.body.return)).toEqual(['RR1']);
    expect(res.body.return.items[0]).toMatchObject({ fromPrice: 350, departure: { airport: { code: arrCode } }, arrival: { airport: { code: 'CAI' } } });
  });

  it('FLT-12a: no return flights gives an empty return list, not an error', async () => {
    const res = await search('departureDate=2030-06-10&returnDate=2030-06-20').expect(200);
    expect(res.body.outbound.items).toHaveLength(3);
    expect(res.body.return).toMatchObject({ items: [], total: 0, totalPages: 0 });
  });

  it('FLT-12a: a return date before the departure date is a 400 INVALID_DATES', async () => {
    const res = await search('departureDate=2030-06-10&returnDate=2030-06-09').expect(400);
    expect(res.body.code).toBe('INVALID_DATES');
  });

  it('GEN-04: no flights found is 200 with an empty list', async () => {
    const res = await search('departureDate=2031-01-01').expect(200);
    expect(res.body.outbound).toMatchObject({ items: [], total: 0, totalPages: 0 });
  });

  it('FLT-12b: rejects more infants than adults and zero adults', async () => {
    const infants = await search('departureDate=2030-06-10&adults=1&infants=2').expect(400);
    expect(infants.body.code).toBe('INVALID_PASSENGERS');
    const none = await search('departureDate=2030-06-10&adults=0').expect(400);
    expect(none.body.code).toBe('VALIDATION_FAILED');
  });

  it('GEN-02: rejects missing or bad parameters, unknown fields, unknown or identical airports, impossible dates', async () => {
    const missing = await t.http.get('/api/flights/search?to=DXB').expect(400);
    expect(missing.body.code).toBe('VALIDATION_FAILED');
    await search('departureDate=tomorrow').expect(400);
    await search('departureDate=2030-06-10&admin=true').expect(400);
    await search('departureDate=2030-06-10&cabinClass=LUXURY').expect(400);
    expect((await t.http.get('/api/flights/search?from=CAI&to=ZZZ&departureDate=2030-06-10').expect(400)).body.code).toBe('UNKNOWN_AIRPORT');
    expect((await t.http.get('/api/flights/search?from=CAI&to=CAI&departureDate=2030-06-10').expect(400)).body.code).toBe('SAME_AIRPORTS');
    expect((await search('departureDate=2030-02-31').expect(400)).body.code).toBe('INVALID_DATE');
  });

  it('is not shadowed by GET /api/flights/:id (route order)', async () => {
    const res = await search('departureDate=2030-06-10').expect(200);
    expect(res.body.code).not.toBe('INVALID_ID');
  });
});