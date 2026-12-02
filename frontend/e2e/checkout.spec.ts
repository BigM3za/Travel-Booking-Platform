// Owner: Member 6. PAY-01, PAY-02, HTL-17: the shared checkout up to the payment step. The e2e backend has no
// Stripe keys (conventions section 16), so the charge itself is demonstrated live with `stripe listen`.
import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const password = 'Traveller123!';

async function newTraveller(request: APIRequestContext): Promise<void> {
  const email = `checkout-${randomUUID()}@example.test`;
  expect((await request.post('/api/auth/register', { data: { name: 'Checkout Traveller', email, password, acceptTerms: true } })).ok()).toBeTruthy();
  expect((await request.post('/api/auth/login', { data: { email, password } })).ok()).toBeTruthy();
}

/** Holds one free room at a seeded hotel on random far-future dates, so parallel tests never collide. */
async function holdHotelRoom(request: APIRequestContext): Promise<string> {
  const hotels = await (await request.get('/api/hotels', { params: { limit: 1 } })).json();
  const hotelId: string = hotels.items[0]._id ?? hotels.items[0].id;
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  // Seeded rooms are bookable up to today + 180 days; another test may hold the same room, so try a few dates.
  for (let tries = 0; tries < 8; tries += 1) {
    const start = 30 + Math.floor(Math.random() * 140);
    const stay = { checkIn: day(start), checkOut: day(start + 2) };
    const available = await (await request.get(`/api/hotels/${hotelId}/rooms/available`, { params: stay })).json();
    const room = (available.items ?? available)[0];
    if (!room) continue;
    const hold = await request.post('/api/hotel-bookings', { data: { hotelId, ...stay, rooms: [{ roomId: room._id ?? room.id, adults: 1, childrenAges: [] }] } });
    if (hold.status() === 201) {
      const body = await hold.json();
      return body._id ?? body.id;
    }
  }
  throw new Error('No free seeded room found for the checkout test.');
}

test('a guest is sent to log in before checkout', async ({ page }) => {
  await page.goto('/checkout/HOTEL/665f1c2a8b7e4f0012345678');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fcheckout%2FHOTEL%2F665f1c2a8b7e4f0012345678$/);
});

test('a traveller reviews a held reservation and its policies before paying', async ({ page }) => {
  await newTraveller(page.request);
  const bookingId = await holdHotelRoom(page.request);

  await page.goto(`/checkout/HOTEL/${bookingId}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Policies' })).toBeVisible();
  await expect(page.getByText(/refund\./).first()).toBeVisible();
  await expect(page.getByText('Total')).toBeVisible();
  // With a pk_test key the Stripe card form appears; without one the page says so instead of faking a payment.
  await expect(page.getByRole('button', { name: /^Pay / }).or(page.getByText('Card payments are not set up on this computer'))).toBeVisible();

  await page.goto(`/checkout/HOTEL/${bookingId}/result`);
  await expect(page.getByText('Not paid yet').filter({ visible: true })).toBeVisible();
});

test("another traveller's booking looks like a missing one", async ({ page, browser }) => {
  await newTraveller(page.request);
  const bookingId = await holdHotelRoom(page.request);

  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await newTraveller(otherPage.request);
  await otherPage.goto(`/checkout/HOTEL/${bookingId}`);
  await expect(otherPage.getByText('Booking not found').filter({ visible: true })).toBeVisible();
  await other.close();
});
