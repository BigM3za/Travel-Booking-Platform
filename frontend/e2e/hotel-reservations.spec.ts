// Owner: Member 6. HTL-20, GEN-11, PAY-03: "My hotel reservations" and a reservation's details. Runs on the
// in-memory, seeded backend (never Atlas). The e2e backend has no Stripe keys, so a reservation can't become
// Confirmed here: cancellation is covered by unit tests and the live demo with `stripe listen`, and the review form
// on a Completed stay (HTL-23) was checked by hand on the in-memory backend.
import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const password = 'Traveller123!';
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function newTraveller(request: APIRequestContext): Promise<void> {
  const email = `reservations-${randomUUID()}@example.test`;
  expect((await request.post('/api/auth/register', { data: { name: 'Reservation Traveller', email, password, acceptTerms: true } })).ok()).toBeTruthy();
  expect((await request.post('/api/auth/login', { data: { email, password } })).ok()).toBeTruthy();
}

async function holdHotelRoom(request: APIRequestContext): Promise<{ id: string; hotelName: string }> {
  const hotels = await (await request.get('/api/hotels', { params: { limit: 1 } })).json();
  const hotelId: string = hotels.items[0]._id ?? hotels.items[0].id;
  for (let tries = 0; tries < 8; tries += 1) {
    const start = 30 + Math.floor(Math.random() * 140);
    const stay = { checkIn: day(start), checkOut: day(start + 2) };
    const available = await (await request.get(`/api/hotels/${hotelId}/rooms/available`, { params: stay })).json();
    const room = (available.items ?? available)[0];
    if (!room) continue;
    const hold = await request.post('/api/hotel-bookings', { data: { hotelId, ...stay, rooms: [{ roomId: room._id ?? room.id, adults: 1, childrenAges: [] }] } });
    if (hold.status() === 201) {
      const body = await hold.json();
      return { id: body._id ?? body.id, hotelName: body.hotelName };
    }
  }
  throw new Error('No free seeded room found for the reservations test.');
}

test('a held reservation is listed as upcoming and its details show it is not paid yet', async ({ page }) => {
  await newTraveller(page.request);
  const { id, hotelName } = await holdHotelRoom(page.request);

  await page.goto('/bookings/hotels');
  await expect(page.getByRole('heading', { level: 1, name: 'My hotel reservations' })).toBeVisible();
  await expect(page.getByRole('link', { name: hotelName })).toBeVisible();
  await expect(page.getByText('Awaiting payment').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue to payment' })).toHaveAttribute('href', `/checkout/HOTEL/${id}`);

  await page.getByRole('link', { name: 'View details' }).click();
  await expect(page).toHaveURL(new RegExp(`/bookings/hotels/${id}$`));
  await expect(page.getByRole('heading', { level: 1, name: hotelName })).toBeVisible();
  await expect(page.getByText('No payment yet').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel reservation' })).toHaveCount(0); // only Confirmed can be cancelled
  // HTL-23: the review section appears only on Confirmed (a note) and Completed (the form) stays.
  await expect(page.getByRole('heading', { name: /Your review|How was your stay\?/ })).toHaveCount(0);

  await page.goto('/bookings/hotels?group=cancelled');
  await expect(page.getByText('No cancelled reservations').filter({ visible: true }).first()).toBeVisible();
});

test("another traveller's reservation looks like a missing one", async ({ page, browser }) => {
  await newTraveller(page.request);
  const { id } = await holdHotelRoom(page.request);

  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await newTraveller(otherPage.request);
  await otherPage.goto(`/bookings/hotels/${id}`);
  await expect(otherPage.getByText('Reservation not found').filter({ visible: true })).toBeVisible();
  await other.close();
});
