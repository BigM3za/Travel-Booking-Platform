// Owner: Member 7. ITN-21: search, report and clone a public itinerary.
import { expect, test } from '@playwright/test';

const password = process.env.E2E_SEED_PASSWORD ?? 'Travel2026!';

test('a traveller discovers, reports and clones a public itinerary', async ({ page }) => {
  test.setTimeout(90_000);
  const ownerLogin = await page.request.post('/api/auth/login', { data: { email: 'user1@travel.test', password } });
  expect(ownerLogin.ok()).toBeTruthy();

  const created = await page.request.post('/api/itineraries', {
    data: { title: 'Explore Cairo e2e', countries: ['EG'], startDate: '2030-06-10' },
  });
  expect(created.ok()).toBeTruthy();
  const itinerary = await created.json() as { _id: string };
  const addedDay = await page.request.post(`/api/itineraries/${itinerary._id}/days`, { data: { cityId: 'cairo', notes: 'Visit the old city.' } });
  expect(addedDay.ok()).toBeTruthy();
  const published = await page.request.patch(`/api/itineraries/${itinerary._id}`, { data: { visibility: 'PUBLIC' } });
  expect(published.ok()).toBeTruthy();

  const logout = await page.request.post('/api/auth/logout');
  expect(logout.ok()).toBeTruthy();
  const travellerLogin = await page.request.post('/api/auth/login', { data: { email: 'user2@travel.test', password } });
  expect(travellerLogin.ok()).toBeTruthy();

  await page.goto('/explore?q=Explore+Cairo&country=EG&city=cairo&minDays=1&maxDays=1');
  await page.getByRole('link', { name: 'Explore Cairo e2e' }).click();
  await expect(page.getByRole('heading', { name: 'Explore Cairo e2e' })).toBeVisible();
  await expect(page.getByText('Sara Demo').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Day 1 · Cairo' })).toBeVisible();

  await page.getByRole('button', { name: 'Report this itinerary' }).click();
  await page.getByLabel('Reason').fill('This itinerary is for an e2e moderation check.');
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByRole('status')).toContainText('Thanks. An admin will review your report.');

  await page.getByRole('button', { name: 'Clone itinerary' }).click();
  await expect(page).toHaveURL(/\/itineraries\/[a-f\d]{24}$/);
  await expect(page.getByText(/Cloned from/)).toContainText('Explore Cairo e2e');
});

test('privacy and deletion succeed even if refreshing the public pages fails', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const login = await page.request.post('/api/auth/login', { data: { email: 'user1@travel.test', password } });
  expect(login.ok()).toBeTruthy();
  const created = await page.request.post('/api/itineraries', { data: { title: 'Cache refresh e2e', countries: ['EG'], startDate: '2030-07-10' } });
  expect(created.ok()).toBeTruthy();
  const itinerary = await created.json() as { _id: string };
  const itineraryApiPath = `/api/itineraries/${itinerary._id}`;
  expect((await page.request.patch(itineraryApiPath, { data: { visibility: 'PUBLIC' } })).ok()).toBeTruthy();

  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(`/explore/${itinerary._id}`);
  await expect(guest.getByRole('heading', { name: 'Cache refresh e2e' })).toBeVisible();

  const editorPath = `/itineraries/${itinerary._id}/edit`;
  // Fail only the Next.js refresh action, not the real itinerary writes or guest reads.
  await page.route((url) => url.pathname === editorPath, async (route) => {
    const request = route.request();
    if (request.method() === 'POST' && request.headers()['next-action']) await route.abort();
    else await route.continue();
  });
  await page.goto(editorPath);
  const save = page.getByRole('button', { name: 'Save trip details' }).filter({ visible: true });
  await expect(save).toBeEnabled();
  const sharing = save.locator('xpath=ancestor::form').getByLabel('Sharing', { exact: true });
  await sharing.selectOption('PRIVATE');
  const update = page.waitForResponse((response) => response.request().method() === 'PATCH' && new URL(response.url()).pathname === itineraryApiPath);
  await save.click();
  const updateResponse = await update;
  expect(updateResponse.ok()).toBeTruthy();
  expect(updateResponse.request().postDataJSON()).toMatchObject({ visibility: 'PRIVATE' });
  await expect(sharing).toHaveValue('PRIVATE');
  await expect(page.getByRole('status').filter({ hasText: 'Itinerary saved, but its public pages could not be refreshed. They update within a minute.' })).toBeVisible();
  const guestApi = await guest.request.get(`/api/itineraries/public/${itinerary._id}`);
  expect(guestApi.status()).toBe(404);

  // /explore/[id] is ISR (A-701): without the on-demand refresh, the cached copy can stay up to 60 seconds, then the
  // page disappears on its own.
  await expect(async () => {
    await guest.reload();
    await expect(guest.getByRole('heading', { name: 'Page not found' })).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 90_000, intervals: [5_000] });
  await guestContext.close();

  await page.getByRole('button', { name: 'Delete itinerary', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete itinerary', exact: true }).click();
  await expect(page).toHaveURL(/\/itineraries$/);
  await expect(page.getByRole('status').filter({ hasText: 'Itinerary deleted, but its public pages could not be refreshed. They update within a minute.' })).toBeVisible();
  expect((await page.request.get(itineraryApiPath)).status()).toBe(404);
});
