// Owner: Member 5. HTL-01, HTL-03, HTL-04, HTL-06, HTL-08, ACC-15: an administrator creates and deactivates a hotel on
// /admin/hotels, and a new hotel moderator sets up a room on the dashboard. Runs on the in-memory, seeded backend
// (never Atlas).
// Each test creates its own hotel (and moderator), so the seeded hotels other members' tests book are never changed.
// The names start with "Z" and the cities (Riyadh, Tokyo) have no seeded hotel: GET /api/hotels sorts by name, and the
// booking tests take its FIRST hotel and expect free seeded rooms, so a test hotel must never come first.
import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const seedPassword = process.env.E2E_SEED_PASSWORD ?? 'Travel2026!';

async function login(request: APIRequestContext, email: string, password: string): Promise<void> {
  expect((await request.post('/api/auth/login', { data: { email, password } })).ok(), `log in as ${email}`).toBeTruthy();
}

/**
 * Through the API as an administrator: a new hotel in Tokyo and its moderator (ACC-13). The moderator then replaces the
 * temporary password, which ends that session, and logs in again in `moderator` (the browser page's context).
 */
async function hotelWithModerator(admin: APIRequestContext, moderator: APIRequestContext): Promise<string> {
  const tag = randomUUID().slice(0, 8);
  const name = `Zen Garden Tokyo ${tag}`;
  await login(admin, 'admin1@travel.test', seedPassword);
  const created = await admin.post('/api/hotels', {
    data: { name, address: '1-2-3 Test Street, Tokyo', cityId: 'tokyo', countryCode: 'JP', starClass: 3 },
  });
  expect(created.status()).toBe(201);
  const hotel = await created.json();

  const email = `hotel-dashboard-${tag}@example.test`;
  const temporary = 'Temporary2026!';
  const password = 'Moderator2026!';
  const account = await admin.post('/api/admin/moderators', {
    data: {
      name: 'Dashboard Test Moderator',
      email,
      role: 'HOTEL_MODERATOR',
      temporaryPassword: temporary,
      moderatorAssignment: { providerType: 'HOTEL', providerId: hotel._id ?? hotel.id },
    },
  });
  expect(account.status()).toBe(201);

  await login(moderator, email, temporary);
  expect((await moderator.patch('/api/auth/change-password', { data: { currentPassword: temporary, newPassword: password } })).ok()).toBeTruthy();
  await login(moderator, email, password);
  return name;
}

test('an admin creates a hotel, finds it and deactivates it after confirming', async ({ page }) => {
  const name = `Zahrat Riyadh ${randomUUID().slice(0, 8)}`;
  await login(page.request, 'admin1@travel.test', seedPassword);
  await page.goto('/admin/hotels');
  await expect(page.getByRole('heading', { level: 1, name: 'Hotels' })).toBeVisible();

  // While the page streams in, a hidden copy may exist for a moment (conventions.md section 16).
  await page.getByText('New hotel', { exact: true }).filter({ visible: true }).click();
  const form = page.getByRole('form', { name: 'New hotel' });
  await form.getByLabel('Hotel name').fill(name);
  await form.getByLabel('Address').fill('King Fahd Road, Riyadh');
  await form.getByLabel('Country').selectOption('SA');
  await form.getByLabel('City').selectOption('riyadh');
  await form.getByLabel('Star class').selectOption('4');
  await form.getByLabel('Amenities').fill('Pool\nFree Wi-Fi');
  await form.getByRole('button', { name: 'Create hotel' }).click();
  await expect(page.getByText(`${name} created. Assign its moderator under New moderator.`)).toBeVisible();

  // Other tests add hotels too, so search for this one by name.
  const filters = page.getByRole('form', { name: 'Filter hotels' });
  await filters.getByLabel('Hotel name').fill(name);
  await filters.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/search=Zahrat/);
  const row = page.getByRole('list', { name: 'Hotels' }).getByRole('listitem').filter({ hasText: name });
  await expect(row).toHaveCount(1);
  await expect(row.getByText('Active', { exact: true })).toBeVisible();
  await expect(row.getByText('Riyadh, Saudi Arabia')).toBeVisible();

  await row.getByRole('button', { name: 'Deactivate' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(`Deactivate ${name}?`)).toBeVisible();
  await dialog.getByRole('button', { name: 'Deactivate' }).click();
  await expect(row.getByText('Inactive', { exact: true })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Reactivate' })).toBeVisible();

  await page.getByRole('link', { name: 'Inactive', exact: true }).click();
  await expect(page).toHaveURL(/status=inactive/);
  await expect(row).toHaveCount(1);
});

test('a new hotel moderator adds a room, opens dates for it and blocks a night', async ({ page, request }) => {
  const hotelName = await hotelWithModerator(request, page.request);

  await page.goto('/hotel');
  await expect(page.getByRole('heading', { name: hotelName })).toBeVisible();
  await page.goto('/hotel/rooms');

  const addRoom = page.getByRole('form', { name: 'Add a room' });
  await addRoom.getByLabel('Room number or name').fill('101');
  await addRoom.getByLabel('Type').fill('Double');
  await addRoom.getByLabel('Beds').fill('1');
  await addRoom.getByLabel('Max guests').fill('2');
  await addRoom.getByLabel('Price per night (USD)').fill('80');
  await addRoom.getByRole('button', { name: 'Add room' }).click();
  await expect(page).toHaveURL(/\/hotel\/rooms\/[a-f0-9]{24}$/);
  await expect(page.getByText('Room 101 added. Now add the dates it can be booked.')).toBeVisible();

  // The status view shows 14 nights from today; a new room is not open for booking on any of them yet.
  const roomRow = page.getByRole('rowheader', { name: /101/ });
  await expect(roomRow).toContainText('0 available, 0 booked, 14 blocked');

  // The form suggests today to today + 30 (in the hotel's city), which covers the whole view.
  await page.getByRole('form', { name: 'Add bookable dates' }).getByRole('button', { name: 'Add dates' }).click();
  await expect(page.getByText('Dates added')).toBeVisible();
  await expect(roomRow).toContainText('14 available, 0 booked, 0 blocked');

  // The block form suggests tonight only.
  await page.getByRole('form', { name: 'Block dates' }).getByRole('button', { name: 'Block dates' }).click();
  await expect(page.getByText('Dates blocked')).toBeVisible();
  await expect(page.getByText('1 night blocked')).toBeVisible();
  await expect(roomRow).toContainText('13 available, 0 booked, 1 blocked');

  // The hotel-wide status view (HTL-08) shows the same.
  await page.goto('/hotel/availability');
  await expect(page.getByRole('rowheader', { name: /101/ })).toContainText('13 available, 0 booked, 1 blocked');

  // Lifting the block asks first.
  await page.getByRole('rowheader', { name: /101/ }).getByRole('link', { name: '101' }).click();
  await page.getByRole('button', { name: 'Lift block' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Lift block' }).click();
  await expect(page.getByText('No blocked dates in this period.')).toBeVisible();
  await expect(page.getByRole('rowheader', { name: /101/ })).toContainText('14 available, 0 booked, 0 blocked');
});

test('a traveller cannot open the hotel dashboard or the admin hotel list', async ({ page }) => {
  const email = `hotels-traveller-${randomUUID()}@example.test`;
  const password = 'Traveller123!';
  expect((await page.request.post('/api/auth/register', { data: { name: 'Curious Traveller', email, password, acceptTerms: true } })).ok()).toBeTruthy();
  await login(page.request, email, password);

  await page.goto('/hotel/rooms');
  await expect(page).toHaveURL(/\/forbidden/);
  await page.goto('/admin/hotels');
  await expect(page).toHaveURL(/\/forbidden/);
});
