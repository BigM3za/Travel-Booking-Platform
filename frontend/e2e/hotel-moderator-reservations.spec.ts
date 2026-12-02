// Owner: Member 6. HTL-22: a hotel moderator sees their own hotel's reservations with the guest, dates and
// status, and nobody else can open the page. Runs on the in-memory, seeded backend (never Atlas).
import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const seedPassword = process.env.E2E_SEED_PASSWORD ?? 'Travel2026!';
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** A new traveller holds a room at the hotel this moderator manages (Nile Garden in the seed). */
async function holdAtNileGarden(request: APIRequestContext, name: string): Promise<void> {
  const email = `guest-${randomUUID()}@example.test`;
  expect((await request.post('/api/auth/register', { data: { name, email, password: 'Traveller123!', acceptTerms: true } })).ok()).toBeTruthy();
  expect((await request.post('/api/auth/login', { data: { email, password: 'Traveller123!' } })).ok()).toBeTruthy();
  const hotels = await (await request.get('/api/hotels', { params: { limit: 50 } })).json();
  const hotel = hotels.items.find((h: { name: string }) => h.name === 'Nile Garden Hotel');
  const hotelId: string = hotel._id ?? hotel.id;
  for (let tries = 0; tries < 8; tries += 1) {
    const start = 30 + Math.floor(Math.random() * 140);
    const stay = { checkIn: day(start), checkOut: day(start + 2) };
    const available = await (await request.get(`/api/hotels/${hotelId}/rooms/available`, { params: stay })).json();
    const room = (available.items ?? available)[0];
    if (!room) continue;
    const hold = await request.post('/api/hotel-bookings', { data: { hotelId, ...stay, rooms: [{ roomId: room._id ?? room.id, adults: 1, childrenAges: [] }] } });
    if (hold.status() === 201) return;
  }
  throw new Error('No free room at Nile Garden Hotel for the moderator test.');
}

test("a hotel moderator sees a guest's reservation at their hotel", async ({ page, browser }) => {
  const guestName = `Guest ${randomUUID().slice(0, 8)}`;
  const traveller = await browser.newContext();
  await holdAtNileGarden(traveller.request, guestName);
  await traveller.close();

  expect((await page.request.post('/api/auth/login', { data: { email: 'mod.nile-garden@travel.test', password: seedPassword } })).ok()).toBeTruthy();
  await page.goto('/hotel/reservations');
  await expect(page.getByRole('heading', { level: 1, name: 'Reservations' })).toBeVisible();
  // The newest hold may be on a later page (the list is by check-in date): walk the pages until it shows.
  for (let pageNo = 1; pageNo <= 20; pageNo += 1) {
    if (await page.getByText(guestName).count()) break;
    await page.goto(`/hotel/reservations?page=${pageNo + 1}`);
  }
  await expect(page.getByText(guestName).first()).toBeVisible();
});

test('a traveller cannot open the hotel moderator reservations page', async ({ page }) => {
  const email = `not-mod-${randomUUID()}@example.test`;
  expect((await page.request.post('/api/auth/register', { data: { name: 'Not A Moderator', email, password: 'Traveller123!', acceptTerms: true } })).ok()).toBeTruthy();
  expect((await page.request.post('/api/auth/login', { data: { email, password: 'Traveller123!' } })).ok()).toBeTruthy();
  await page.goto('/hotel/reservations');
  await expect(page).toHaveURL(/\/forbidden/);
});
