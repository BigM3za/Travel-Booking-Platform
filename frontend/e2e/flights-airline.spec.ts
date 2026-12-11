// Owner: Member 3. FLT-01, FLT-03, FLT-04, FLT-05, FLT-06, FLT-30: the airline moderator's main workflow (create a flight,
// add and edit a cabin, see it in the list, cancel it after a confirmation), who may open the airline pages, and the
// administrator creating an airline. Runs on the in-memory, seeded backend (never Atlas). Everything the tests change is
// created by the test with a random name, so parallel runs do not collide.
// The moderator is mod.spx@travel.test (Sphinx Air): the seed gives it flights SPX101, SPX201 and SPX301, and FGA11 belongs
// to another airline, which the access test needs.
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';

const seedPassword = process.env.E2E_SEED_PASSWORD ?? 'Travel2026!';
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** Logs in through the API (not the login form: that is Member 2's test). Tried again because the first call after a pause can fail in the Next.js proxy. */
async function login(request: APIRequestContext, email: string): Promise<void> {
  await expect(async () => {
    const response = await request.post('/api/auth/login', { data: { email, password: seedPassword } });
    expect(response.ok()).toBeTruthy();
  }).toPass({ timeout: 15_000 });
}

/** A seeded daily flight on a random day (the seed covers the next 60 days). */
async function seededFlightId(request: APIRequestContext, flightNumber: string, from: string, to: string): Promise<string> {
  const departureDate = day(10 + Math.floor(Math.random() * 45));
  const response = await request.get('/api/flights/search', { params: { from, to, departureDate, adults: 1, limit: 50 } });
  expect(response.ok()).toBeTruthy();
  const found = (await response.json()).outbound.items.find((item: { flightNumber: string }) => item.flightNumber === flightNumber);
  expect(found, `${flightNumber} on ${departureDate}`).toBeTruthy();
  return found._id;
}

test('an airline moderator creates a flight, adds and edits a cabin, finds it in the list and cancels it after confirming', async ({ page }) => {
  test.setTimeout(90_000);
  await login(page.request, 'mod.spx@travel.test');
  const flightNumber = `E${Math.floor(10_000 + Math.random() * 90_000)}`;

  // Dashboard -> flights -> new flight (links, so it works before React has hydrated).
  await page.goto('/airline');
  await page.getByRole('link', { name: 'View flights' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My flights' })).toBeVisible();
  await page.getByRole('link', { name: 'New flight' }).click();
  await expect(page).toHaveURL(/\/airline\/flights\/new$/);

  // The airport lists load in the browser, so choosing from them also means the form is hydrated. Times are LOCAL times.
  await page.getByLabel(/^From/).selectOption('CAI');
  await page.getByLabel(/^To/).selectOption('DXB');
  await page.getByLabel('Flight number').fill(flightNumber);
  await page.getByLabel(/^Departs/).fill(`${day(20)}T10:00`);
  await page.getByLabel(/^Arrives/).fill(`${day(20)}T14:00`);
  await page.getByRole('button', { name: 'Create flight' }).click();
  await expect(page).toHaveURL(/\/airline\/flights\/[a-f0-9]{24}$/);
  const flightId = new URL(page.url()).pathname.split('/').pop() as string;
  await expect(page.getByRole('heading', { level: 1, name: `Flight ${flightNumber}` })).toBeVisible();
  await expect(page.getByText('No cabins yet')).toBeVisible();

  // FLT-04: add an Economy cabin. Retried until the form works (typing before hydration would be reset).
  const addCabin = page.locator('form').filter({ has: page.getByRole('button', { name: 'Add cabin' }) });
  await expect(async () => {
    await addCabin.getByLabel('Cabin class').selectOption('ECONOMY');
    await addCabin.getByLabel('Seats').fill('100');
    await addCabin.getByLabel(/^Price/).fill('250');
    await addCabin.getByRole('button', { name: 'Add cabin' }).click();
    await expect(page.getByRole('button', { name: 'Save cabin' })).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });

  // FLT-05: change the price; only the changed field is sent.
  const editCabin = page.locator('form').filter({ has: page.getByRole('button', { name: 'Save cabin' }) });
  await editCabin.getByLabel(/^Price/).fill('300');
  await editCabin.getByRole('button', { name: 'Save cabin' }).click();
  await expect(page.getByText('EGP 300.00', { exact: true }).first()).toBeVisible();

  // FLT-30: the flight is in the list as Scheduled, with the link to Member 4's bookings page.
  await page.goto(`/airline/flights?status=scheduled&search=${flightNumber}`);
  await expect(page.getByText(flightNumber, { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bookings' })).toHaveAttribute('href', `/airline/flights/${flightId}/bookings`);

  // FLT-06, GEN-03: cancelling asks first; "Go back" keeps the flight, the confirmation cancels it.
  await page.goto(`/airline/flights/${flightId}`);
  await page.getByRole('button', { name: 'Cancel this flight' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Go back' }).click();
  await expect(page.getByRole('button', { name: 'Save cabin' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel this flight' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel flight' }).click();
  await expect(page.getByText('This flight is cancelled')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save cabin' })).toHaveCount(0);

  await page.goto(`/airline/flights?status=cancelled&search=${flightNumber}`);
  await expect(page.getByText(flightNumber, { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Details' })).toBeVisible();
});

test('only an airline moderator reaches the airline pages, and only for their own flights', async ({ page, browser }) => {
  // A guest is sent to log in and comes back.
  await page.goto('/airline');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fairline$/);

  // A traveller is refused.
  const traveller = await browser.newContext();
  const email = `not-airline-${randomUUID()}@example.test`;
  expect((await traveller.request.post('/api/auth/register', { data: { name: 'Not A Moderator', email, password: 'Traveller123!', acceptTerms: true } })).ok()).toBeTruthy();
  expect((await traveller.request.post('/api/auth/login', { data: { email, password: 'Traveller123!' } })).ok()).toBeTruthy();
  const travellerPage = await traveller.newPage();
  await travellerPage.goto('/airline/flights');
  await expect(travellerPage).toHaveURL(/\/forbidden/);
  await traveller.close();

  // A moderator sees "not found" for another airline's flight and for a malformed id.
  await login(page.request, 'mod.spx@travel.test');
  const otherAirlineFlight = await seededFlightId(page.request, 'FGA11', 'DXB', 'LHR');
  await page.goto(`/airline/flights/${otherAirlineFlight}`);
  await expect(page.getByText("We couldn't find this flight")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel this flight' })).toHaveCount(0);
  await page.goto('/airline/flights/not-an-id');
  await expect(page.getByText("We couldn't find this flight")).toBeVisible();
});

test('an administrator creates an airline and finds it by name', async ({ page }) => {
  test.setTimeout(60_000);
  await login(page.request, 'admin1@travel.test');
  const name = `E2E Air ${randomUUID().slice(0, 8)}`;
  const code = Math.random().toString(36).slice(2, 5).toUpperCase().padEnd(3, 'X');

  await page.goto('/admin/airlines');
  await expect(page.getByRole('heading', { level: 1, name: 'Airlines' })).toBeVisible();
  const create = page.locator('form').filter({ has: page.getByRole('button', { name: 'Create airline' }) });
  await expect(async () => {
    await create.getByLabel('Airline name').fill(name);
    await create.getByLabel('Code').fill(code);
    await create.getByRole('button', { name: 'Create airline' }).click();
    await expect(page.getByText(/created\. Assign a moderator/)).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });

  await page.goto(`/admin/airlines?search=${encodeURIComponent(name)}`);
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(`Code ${code}`).filter({ visible: true })).toBeVisible();
});
