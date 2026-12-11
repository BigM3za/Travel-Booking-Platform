// Owner: Member 4. FLT-12, FLT-19, FLT-21, FLT-22, FLT-25, FLT-29: hold seats, add passengers, review and reach
// checkout; resume the hold from "My flight bookings"; and the airline moderator's view of a flight. Runs on the
// in-memory, seeded backend (never Atlas). That backend has no Stripe keys, so a booking can't become Confirmed
// here: the e-ticket and the cancellation are covered by unit tests and the live demo with `stripe listen`.
// The tests start on the booking page, where Member 3's search results hand over.
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const password = 'Traveller123!';
const seedPassword = process.env.E2E_SEED_PASSWORD ?? 'Travel2026!';
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

interface SeededFlight {
  id: string;
  cabins: { id: string; cabinClass: string; seatsRemaining: number }[];
}

/** Setup only. Now and then the first call after a pause fails in the Next.js proxy (ECONNRESET), so it is tried again. */
async function newTraveller(request: APIRequestContext): Promise<void> {
  await expect(async () => {
    const email = `flight-booking-${randomUUID()}@example.test`;
    const registered = await request.post('/api/auth/register', { data: { name: 'Flight Traveller', email, password, acceptTerms: true } });
    expect(registered.status()).toBe(201);
    expect((await request.post('/api/auth/login', { data: { email, password } })).ok()).toBeTruthy();
  }).toPass({ timeout: 15_000 });
}

/** A seeded daily flight on a random day (the seed covers the next 60 days), so parallel tests rarely share one. */
async function seededFlight(request: APIRequestContext, flightNumber: string, from: string, to: string): Promise<SeededFlight> {
  const departureDate = day(10 + Math.floor(Math.random() * 45));
  const response = await request.get('/api/flights/search', { params: { from, to, departureDate, adults: 1, limit: 50 } });
  expect(response.ok()).toBeTruthy();
  const found = (await response.json()).outbound.items.find((item: { flightNumber: string }) => item.flightNumber === flightNumber);
  expect(found, `${flightNumber} on ${departureDate}`).toBeTruthy();
  return {
    id: found._id,
    cabins: found.cabins.map((cabin: { _id: string; cabinClass: string; seatsRemaining: number }) => ({
      id: cabin._id,
      cabinClass: cabin.cabinClass,
      seatsRemaining: cabin.seatsRemaining,
    })),
  };
}

function economy(flight: SeededFlight) {
  const cabin = flight.cabins.find((item) => item.cabinClass === 'ECONOMY');
  if (!cabin) throw new Error('The seeded flight has no Economy cabin.');
  return cabin;
}

async function holdOneSeat(request: APIRequestContext, flight: SeededFlight): Promise<string> {
  const response = await request.post('/api/flight-bookings/hold', {
    data: {
      tripType: 'ONE_WAY',
      segments: [{ flightId: flight.id, cabinId: economy(flight).id }],
      passengerCounts: { adults: 1, children: 0, infants: 0 },
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).id;
}

const traveller = (page: Page, name: string) => page.getByRole('region', { name });

test('a traveller holds seats, adds passengers with a bag, reviews the price and reaches checkout', async ({ page }) => {
  await newTraveller(page.request);
  const flight = await seededFlight(page.request, 'SPX101', 'CAI', 'DXB');
  await page.goto(`/flights/${flight.id}/book?adults=1&infants=1&cabinClass=ECONOMY`);

  // Changing the cabin updates the fare only once React has hydrated the form; typing earlier would be reset.
  const cabin = page.getByLabel('Outbound cabin');
  await expect(async () => {
    await cabin.selectOption({ label: await cabin.locator('option', { hasText: 'BUSINESS' }).innerText() });
    await expect(page.getByText('Outbound fare EGP 520.00')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await cabin.selectOption(economy(flight).id);

  // More infants than adults is caught next to the field, before any request.
  await page.getByLabel('Infants').fill('2');
  await page.getByRole('button', { name: 'Hold seats' }).click();
  await expect(page.getByText('There cannot be more infants than adults.')).toBeVisible();
  await page.getByLabel('Infants').fill('1');
  await page.getByRole('button', { name: 'Hold seats' }).click();

  // FLT-22: the hold is in the URL, and the countdown runs on the passenger step.
  await expect(page.getByRole('heading', { level: 1, name: 'Passenger details' })).toBeVisible();
  await expect(page).toHaveURL(/[?&]bookingId=[a-f0-9]{24}/);
  const bookingId = new URL(page.url()).searchParams.get('bookingId');
  await expect(page.getByText(/^Hold expires .+ UTC$/)).toBeVisible();

  // FLT-19: one block per traveller. An infant's date of birth that makes them an adult is refused by the backend.
  const adult = traveller(page, 'Traveller 1 · Adult');
  const infant = traveller(page, 'Traveller 2 · Infant');
  await adult.getByLabel('Full name').fill('Sara Test');
  await adult.getByLabel('Date of birth').fill('1998-04-15');
  await adult.getByLabel('Passport or ID number').fill('P1234567');
  await adult.getByRole('button', { name: 'Add a bag' }).click();
  await adult.getByLabel('Bag 1 weight (kg)').fill('12.5');
  await infant.getByLabel('Full name').fill('Baby Test');
  await infant.getByLabel('Date of birth').fill('1998-04-15');
  await infant.getByLabel('Passport or ID number').fill('P7654321');
  await page.getByRole('button', { name: 'Continue to summary' }).click();
  await expect(page.getByText('Passenger type must be ADULT for the supplied date of birth')).toBeVisible();

  await infant.getByLabel('Date of birth').fill(day(-200));
  await page.getByRole('button', { name: 'Continue to summary' }).click();

  // FLT-21: the summary. Adult $180 + infant 10% $18, one extra bag $40 (Sphinx Air's seeded policy).
  await expect(page.getByRole('heading', { level: 1, name: 'Review your booking' })).toBeVisible();
  await expect(page.getByText('Sara Test')).toBeVisible();
  await expect(page.getByText('Baby Test')).toBeVisible();
  await expect(page.getByText('1 extra bag: 12.5 kg')).toBeVisible();
  for (const amount of ['EGP 198.00', 'EGP 40.00', 'EGP 238.00']) await expect(page.getByText(amount, { exact: true })).toBeVisible();

  // Hand-over to Member 6's checkout. Its error state has the same heading, so check what only a loaded flight shows.
  await page.getByRole('link', { name: 'Continue to payment' }).click();
  await expect(page).toHaveURL(new RegExp(`/checkout/FLIGHT/${bookingId}$`));
  await expect(page.getByText('Review your flights, accept the policies and pay.').filter({ visible: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Policies' }).filter({ visible: true })).toBeVisible();
  await expect(page.getByText('EGP 238.00').filter({ visible: true }).first()).toBeVisible();
});

test('a held booking is resumed from My flight bookings, and looks missing to another traveller', async ({ page, browser }) => {
  await newTraveller(page.request);
  const flight = await seededFlight(page.request, 'SPX201', 'CAI', 'LHR');
  const bookingId = await holdOneSeat(page.request, flight);

  await page.goto('/bookings/flights');
  await expect(page.getByRole('heading', { level: 1, name: 'My flight bookings' })).toBeVisible();
  await expect(page.getByText('Awaiting payment').filter({ visible: true })).toBeVisible();
  await page.getByRole('link', { name: 'View details' }).click();
  await expect(page).toHaveURL(new RegExp(`/bookings/flights/${bookingId}$`));
  await expect(page.getByText('Not paid yet').filter({ visible: true })).toBeVisible();
  // Never offered before the backend says Confirmed.
  await expect(page.getByRole('button', { name: 'Download e-ticket' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancel booking' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Continue booking' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Passenger details' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/flights/${flight.id}/book\\?bookingId=${bookingId}$`));

  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await newTraveller(otherPage.request);
  await otherPage.goto(`/bookings/flights/${bookingId}`);
  await expect(otherPage.getByText('Booking not found').filter({ visible: true })).toBeVisible();
  await other.close();
});

test("an airline moderator sees their flight's seats and exports the CSV, but not another airline's flight", async ({ page, browser }) => {
  const guest = await browser.newContext();
  await newTraveller(guest.request);
  const flight = await seededFlight(guest.request, 'SPX301', 'CAI', 'RUH');
  const otherAirline = await seededFlight(guest.request, 'FGA11', 'DXB', 'LHR');
  await holdOneSeat(guest.request, flight);

  // A traveller cannot open the page.
  const guestPage = await guest.newPage();
  await guestPage.goto(`/airline/flights/${flight.id}/bookings`);
  await expect(guestPage).toHaveURL(/\/forbidden/);
  await guest.close();

  expect((await page.request.post('/api/auth/login', { data: { email: 'mod.spx@travel.test', password: seedPassword } })).ok()).toBeTruthy();
  await page.goto(`/airline/flights/${flight.id}/bookings`);
  await expect(page.getByRole('heading', { level: 1, name: 'Bookings for SPX301' })).toBeVisible();
  // The held seat is gone from the cabin, but an unpaid hold is not a booking yet.
  await expect(page.getByText(`${economy(flight).seatsRemaining - 1} seats left`, { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByText('No bookings yet').filter({ visible: true })).toBeVisible();

  // Before hydration the plain link downloads the file too, so no wait is needed.
  const downloading = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export passengers (CSV)' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe(`flight-${flight.id}-passengers.csv`);
  expect((await readFile(await download.path(), 'utf8')).trim()).toBe('reference,passengerName,cabin,seats,status');

  await page.goto(`/airline/flights/${otherAirline.id}/bookings`);
  await expect(page.getByText('This provider is not assigned to you').filter({ visible: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Export passengers (CSV)' })).toHaveCount(0);
});
