// Owner: Member 1. Release walkthrough (GEN-03, GEN-04, GEN-14 to GEN-17): every page of the work plan, opened
// as each role that can use it, on a phone-sized screen, against the in-memory, seeded backend (never Atlas).
// Each page must load without an error state (or Next.js's own error page), fit the screen without sideways
// scrolling and, when public, carry a title and description. Pages a role can't use must send it away.
// The deeper workflows are in each member's own spec; this one catches a page that is broken, missing or
// unprotected, and lists every problem at once (soft checks).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const seedPassword = process.env.E2E_SEED_PASSWORD ?? 'Travel2026!';
const password = 'Traveller123!';
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const idOf = (record: { _id?: string; id?: string }) => (record._id ?? record.id) as string;

test.use({ viewport: { width: 375, height: 812 } });
test.describe.configure({ timeout: 240_000 });

/** Words that only appear when a page or one of its parts failed to load. */
const FAILURE_TEXT = /couldn['’]t be loaded|could not load|something went wrong|application error|unhandled runtime error/i;

async function login(request: APIRequestContext, email: string, pass = seedPassword): Promise<void> {
  expect((await request.post('/api/auth/login', { data: { email, password: pass } })).ok(), `log in as ${email}`).toBeTruthy();
}

async function newTraveller(request: APIRequestContext): Promise<void> {
  const email = `walkthrough-${randomUUID()}@example.test`;
  expect((await request.post('/api/auth/register', { data: { name: 'Walkthrough Traveller', email, password, acceptTerms: true } })).ok()).toBeTruthy();
  await login(request, email, password);
}

/** Opens a page and checks it loaded for this role (soft, so one run reports every broken page). */
async function opens(page: Page, path: string, options: { isPublic?: boolean } = {}): Promise<void> {
  await test.step(path, async () => {
    const response = await page.goto(path);
    expect.soft(response?.status() ?? 0, `${path}: HTTP status`).toBeLessThan(400);
    const target = path.split('?')[0];
    if (target !== '/login') {
      expect.soft(new URL(page.url()).pathname, `${path}: not sent to login or the no-access page`).not.toMatch(/^\/(login|forbidden)$/);
    }
    await expect.soft(page.locator('h1').first(), `${path}: has a page heading`).toBeVisible();
    // A page with loading.tsx streams, so its not-found page (global or the member's own, e.g. "Flight not
    // found") can still answer 200: check the heading too.
    await expect.soft(page.locator('h1').first(), `${path}: not a not-found page`).not.toHaveText(/not found/i);
    await page.waitForLoadState('networkidle').catch(() => undefined);
    const failures = await page.locator('main').getByText(FAILURE_TEXT).count();
    expect.soft(failures, `${path}: no error state`).toBe(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect.soft(overflow, `${path}: no sideways scrolling at 375 px`).toBeLessThanOrEqual(1);
    if (options.isPublic) {
      expect.soft((await page.title()).trim(), `${path}: has a title`).not.toBe('');
      const description = await page.locator('meta[name="description"]').getAttribute('content').catch(() => null);
      expect.soft(description?.trim(), `${path}: has a description`).toBeTruthy();
    }
  });
}

/** Opens a page the role must not use, and checks it was sent to log in (guests) or to "no access". */
async function refused(page: Page, path: string, to: 'login' | 'forbidden'): Promise<void> {
  await test.step(`${path} is refused`, async () => {
    await page.goto(path);
    // Guests are redirected by proxy.ts; other roles by the role layout, which streams, so Next.js finishes that
    // redirect in the browser: wait for the address to change.
    await expect.soft(page, `${path}: refused`).toHaveURL(to === 'login' ? /\/login\?returnTo=/ : /\/forbidden$/);
  });
}

/** A seeded flight a few weeks ahead (the seed covers the next 60 days). */
async function seededFlight(request: APIRequestContext): Promise<{ id: string; economyCabinId: string }> {
  const response = await request.get('/api/flights/search', { params: { from: 'CAI', to: 'DXB', departureDate: day(20), adults: 1, limit: 50 } });
  expect(response.ok()).toBeTruthy();
  const flight = (await response.json()).outbound.items[0];
  expect(flight, 'a seeded CAI to DXB flight').toBeTruthy();
  const cabin = flight.cabins.find((item: { cabinClass: string }) => item.cabinClass === 'ECONOMY');
  return { id: idOf(flight), economyCabinId: idOf(cabin) };
}

async function firstHotelId(request: APIRequestContext): Promise<string> {
  const hotels = await (await request.get('/api/hotels', { params: { limit: 1 } })).json();
  return idOf(hotels.items[0]);
}

/** A free room in the first hotel for a two-night stay, or null if none is found. */
async function freeStay(request: APIRequestContext, hotelId: string) {
  for (let tries = 0; tries < 8; tries += 1) {
    const start = 30 + Math.floor(Math.random() * 140);
    const stay = { checkIn: day(start), checkOut: day(start + 2) };
    const available = await (await request.get(`/api/hotels/${hotelId}/rooms/available`, { params: stay })).json();
    const room = (available.items ?? available)[0];
    if (room) return { ...stay, roomId: idOf(room) };
  }
  return null;
}

test('a guest can open every public page, and is sent to log in from private ones', async ({ page }) => {
  const flight = await seededFlight(page.request);
  const hotelId = await firstHotelId(page.request);

  // Public content to look at: a published post with a tag and a public itinerary, written by a fresh traveller,
  // read in a separate context so this page stays a guest.
  const author = await page.context().browser()!.newContext();
  await newTraveller(author.request);
  const tag = `walk${randomUUID().slice(0, 8)}`;
  const post = await (await author.request.post('/api/posts', { data: { title: `Walkthrough post ${tag}`, body: 'A short trip report.', status: 'PUBLISHED', tags: [tag] } })).json();
  const itinerary = await (await author.request.post('/api/itineraries', { data: { title: `Walkthrough trip ${tag}`, countries: ['EG'], startDate: '2030-08-10' } })).json();
  expect((await author.request.patch(`/api/itineraries/${idOf(itinerary)}`, { data: { visibility: 'PUBLIC' } })).ok()).toBeTruthy();
  const me = await (await author.request.get('/api/auth/me')).json();
  await author.close();

  for (const path of [
    '/',
    '/login',
    '/register',
    '/flights',
    `/flights?from=CAI&to=DXB&departureDate=${day(20)}&adults=1`,
    `/flights/${flight.id}`,
    '/hotels',
    `/hotels/${hotelId}`,
    '/blog',
    `/blog/${idOf(post)}`,
    `/blog/tags/${tag}`,
    `/authors/${idOf(me)}`,
    '/explore',
    `/explore/${idOf(itinerary)}`,
  ]) {
    await opens(page, path, { isPublic: true });
  }

  for (const path of ['/account', '/notifications', '/bookings/flights', '/bookings/hotels', '/itineraries', '/blog/new', '/admin', '/airline', '/hotel']) {
    await refused(page, path, 'login');
  }
});

test('a traveller can open every traveller page, and not the admin or moderator ones', async ({ page }) => {
  await newTraveller(page.request);
  const flight = await seededFlight(page.request);
  const hotelId = await firstHotelId(page.request);

  const flightHold = await page.request.post('/api/flight-bookings/hold', {
    data: { tripType: 'ONE_WAY', segments: [{ flightId: flight.id, cabinId: flight.economyCabinId }], passengerCounts: { adults: 1, children: 0, infants: 0 } },
  });
  expect(flightHold.status()).toBe(201);
  const flightBookingId = idOf(await flightHold.json());

  const stay = await freeStay(page.request, hotelId);
  expect(stay, 'a free seeded room').toBeTruthy();
  const hotelHold = await page.request.post('/api/hotel-bookings', {
    data: { hotelId, checkIn: stay!.checkIn, checkOut: stay!.checkOut, rooms: [{ roomId: stay!.roomId, adults: 1, childrenAges: [] }] },
  });
  expect(hotelHold.status()).toBe(201);
  const hotelBookingId = idOf(await hotelHold.json());

  const later = await freeStay(page.request, hotelId);
  const post = await (await page.request.post('/api/posts', { data: { title: 'Walkthrough draft', body: 'Not published yet.' } })).json();
  const itinerary = await (await page.request.post('/api/itineraries', { data: { title: 'Walkthrough private trip', countries: ['EG'], startDate: '2030-09-10' } })).json();

  for (const path of [
    '/account',
    '/account/password',
    '/notifications',
    `/flights/${flight.id}/book?cabinClass=ECONOMY&adults=1`,
    `/flights/${flight.id}/book?bookingId=${flightBookingId}`,
    ...(later ? [`/hotels/${hotelId}/book?checkIn=${later.checkIn}&checkOut=${later.checkOut}&guests=1&roomIds=${later.roomId}`] : []),
    `/checkout/FLIGHT/${flightBookingId}`,
    `/checkout/HOTEL/${hotelBookingId}`,
    `/checkout/HOTEL/${hotelBookingId}/result`,
    '/bookings/flights',
    `/bookings/flights/${flightBookingId}`,
    '/bookings/hotels',
    `/bookings/hotels/${hotelBookingId}`,
    '/itineraries',
    '/itineraries/new',
    `/itineraries/${idOf(itinerary)}`,
    `/itineraries/${idOf(itinerary)}/edit`,
    '/blog/new',
    '/blog/mine',
    `/blog/${idOf(post)}/edit`,
  ]) {
    await opens(page, path);
  }

  for (const path of ['/admin', '/admin/reports', '/airline', '/hotel']) await refused(page, path, 'forbidden');
});

test('an admin can open every admin page', async ({ page }) => {
  await login(page.request, 'admin1@travel.test');
  for (const path of [
    '/admin',
    '/admin/accounts',
    '/admin/moderators/new',
    '/admin/moderators/new?type=airline',
    '/admin/providers',
    '/admin/providers?type=airline',
    '/admin/bookings',
    '/admin/audit-logs',
    '/admin/reports',
    '/admin/airlines',
    '/admin/hotels',
    '/notifications',
  ]) {
    await opens(page, path);
  }
  for (const path of ['/airline', '/hotel']) await refused(page, path, 'forbidden');
});

test('an airline moderator can open every airline page, and not the hotel or admin ones', async ({ page }) => {
  await login(page.request, 'mod.spx@travel.test');
  const me = await (await page.request.get('/api/auth/me')).json();
  const airlineId = me.moderatorAssignment.providerId as string;
  const flights = await (await page.request.get(`/api/airlines/${airlineId}/flights`, { params: { limit: 1 } })).json();
  const flightId = idOf(flights.items[0]);

  for (const path of [
    '/airline',
    '/airline/profile',
    '/airline/policies',
    '/airline/flights',
    '/airline/flights/new',
    `/airline/flights/${flightId}`,
    `/airline/flights/${flightId}/bookings`,
    '/notifications',
  ]) {
    await opens(page, path);
  }
  for (const path of ['/hotel', '/admin']) await refused(page, path, 'forbidden');
});

test('a hotel moderator can open every hotel page, and not the airline or admin ones', async ({ page }) => {
  await login(page.request, 'mod.nile-garden@travel.test');
  const me = await (await page.request.get('/api/auth/me')).json();
  const hotelId = me.moderatorAssignment.providerId as string;
  const hotel = await (await page.request.get(`/api/hotels/${hotelId}`)).json();
  const roomId = idOf(hotel.rooms[0]);

  for (const path of [
    '/hotel',
    '/hotel/profile',
    '/hotel/policies',
    '/hotel/rooms',
    `/hotel/rooms/${roomId}`,
    '/hotel/availability',
    '/hotel/reservations',
    '/notifications',
  ]) {
    await opens(page, path);
  }
  for (const path of ['/airline', '/admin']) await refused(page, path, 'forbidden');
});
