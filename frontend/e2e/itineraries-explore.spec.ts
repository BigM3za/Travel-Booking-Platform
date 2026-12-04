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
  await expect(page.getByText('Shared by').locator('..')).toContainText('Sara Demo');
  await expect(page.getByRole('heading', { name: 'Day 1 · Cairo' })).toBeVisible();

  await page.getByRole('button', { name: 'Report this itinerary' }).click();
  await page.getByLabel('Reason').fill('This itinerary is for an e2e moderation check.');
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByRole('status')).toContainText('Thanks. An admin will review your report.');

  await page.getByRole('button', { name: 'Clone itinerary' }).click();
  await expect(page).toHaveURL(/\/itineraries\/[a-f\d]{24}$/);
  await expect(page.getByText(/Cloned from/)).toContainText('Explore Cairo e2e');
});
