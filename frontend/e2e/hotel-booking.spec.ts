// Owner: Member 6. HTL-16, HTL-18: book rooms picked on the hotel page, hold them and reach checkout. Runs on the
// in-memory, seeded backend (never Atlas). Each test registers its own traveller and uses random far-future
// dates inside the seeded rooms' availability (today + 180 days), so parallel tests don't collide.
import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const password = 'Traveller123!';
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function newTraveller(request: APIRequestContext): Promise<void> {
  const email = `hotel-booking-${randomUUID()}@example.test`;
  expect((await request.post('/api/auth/register', { data: { name: 'Hotel Traveller', email, password, acceptTerms: true } })).ok()).toBeTruthy();
  expect((await request.post('/api/auth/login', { data: { email, password } })).ok()).toBeTruthy();
}

/** A seeded hotel and a stay with at least `count` free rooms, as Member 5's "Book" button would link to it. */
async function bookingLink(request: APIRequestContext, count: number): Promise<{ href: string; roomNames: string[] }> {
  const hotels = await (await request.get('/api/hotels', { params: { limit: 1 } })).json();
  const hotelId: string = hotels.items[0]._id ?? hotels.items[0].id;
  for (let tries = 0; tries < 8; tries += 1) {
    const start = 30 + Math.floor(Math.random() * 140);
    const checkIn = day(start);
    const checkOut = day(start + 2);
    const available = await (await request.get(`/api/hotels/${hotelId}/rooms/available`, { params: { checkIn, checkOut } })).json();
    const rooms: { _id?: string; id?: string; name: string; maxOccupancy: number }[] = (available.items ?? available).filter((r: { maxOccupancy: number }) => r.maxOccupancy >= 2);
    if (rooms.length < count) continue;
    const picked = rooms.slice(0, count);
    const roomIds = picked.map((r) => r._id ?? r.id).join(',');
    return { href: `/hotels/${hotelId}/book?checkIn=${checkIn}&checkOut=${checkOut}&guests=${count + 1}&roomIds=${roomIds}`, roomNames: picked.map((r) => r.name) };
  }
  throw new Error('No free seeded rooms found for the hotel booking test.');
}

test('a traveller assigns guests to two rooms, holds them and reaches checkout', async ({ page }) => {
  await newTraveller(page.request);
  const { href, roomNames } = await bookingLink(page.request, 2);

  await page.goto(href);
  for (const name of roomNames) await expect(page.getByRole('heading', { name })).toBeVisible();

  // "Add a child" only works once React has hydrated the form; typing earlier would be reset.
  await expect(async () => {
    await page.getByRole('button', { name: 'Add a child' }).first().click();
    await expect(page.getByLabel('Child 1 age')).toBeVisible({ timeout: 1000 });
  }).toPass();
  const adults = page.getByLabel('Adults').filter({ visible: true });

  // One adult and a child in the first room (it sleeps 2), with an age the backend accepts.
  await adults.first().fill('1');
  await page.getByLabel('Child 1 age').fill('7');
  // Too many people in the second room is caught next to the field before any request.
  await adults.nth(1).fill('9');
  await page.getByRole('button', { name: /^Hold these 2 rooms/ }).click();
  await expect(page.getByText('This room sleeps at most 2.').filter({ visible: true })).toBeVisible();
  await adults.nth(1).fill('1');

  await page.getByRole('button', { name: /^Hold these 2 rooms/ }).click();
  await expect(page).toHaveURL(/\/checkout\/HOTEL\/[a-f0-9]{24}$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible();
  for (const name of roomNames) await expect(page.getByText(name).first()).toBeVisible();
});

test('a broken hand-over sends the traveller back to choose rooms', async ({ page }) => {
  await newTraveller(page.request);
  await page.goto('/hotels/665f1c2a8b7e4f0012345678/book?checkIn=2030-01-05&checkOut=2030-01-01');
  await expect(page.getByText('Choose your dates and rooms first').filter({ visible: true })).toBeVisible();
});
