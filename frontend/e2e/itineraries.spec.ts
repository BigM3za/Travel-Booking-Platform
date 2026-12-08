// Owner: Member 7. ITN-01, ITN-03, ITN-05, ITN-10: create a trip and add a day and activity.
import { expect, test } from '@playwright/test';

const password = process.env.E2E_SEED_PASSWORD ?? 'Travel2026!';

test('a traveller creates an itinerary, adds a day and plans an activity', async ({ page }) => {
  test.setTimeout(90_000);
  const login = await page.request.post('/api/auth/login', {
    data: { email: 'user1@travel.test', password },
  });
  expect(login.ok()).toBeTruthy();

  await page.goto('/itineraries/new');
  await page.getByLabel('Itinerary title').fill('Cairo weekend');
  const country = page.getByLabel('Countries');
  await expect(country).toBeEnabled();
  await country.selectOption('EG');
  await page.getByRole('button', { name: 'Add country' }).click();
  await page.getByLabel('First day').fill('2030-06-10');
  await page.getByRole('button', { name: 'Create itinerary' }).click();
  await expect(page).toHaveURL(/\/itineraries\/[a-f\d]{24}$/);

  await page.getByRole('link', { name: 'Edit itinerary' }).click();
  await page.getByLabel('City').last().selectOption('cairo');
  await page.getByRole('button', { name: 'Add day' }).click();
  await expect(page.getByRole('heading', { name: 'Day 1' })).toBeVisible();

  await page.locator('summary', { hasText: 'Add activity' }).click();
  await page.getByLabel('Activity name').fill('Visit the Citadel');
  await page.getByLabel('Time').last().fill('09:30');
  await page.getByRole('button', { name: 'Add activity', exact: true }).click();
  await expect(page.getByLabel('Activity name').first()).toHaveValue('Visit the Citadel');

  const editActivityForm = page.getByRole('button', { name: 'Save activity' }).locator('xpath=ancestor::form');
  const savedTime = editActivityForm.getByLabel('Time');
  await expect(savedTime).toHaveValue('09:30');
  await savedTime.fill('');
  await expect(savedTime).toHaveValue('');
  const update = page.waitForResponse((response) =>
    response.request().method() === 'PATCH' && response.url().includes('/api/activities/'),
  );
  await editActivityForm.getByRole('button', { name: 'Save activity' }).click();
  const updateResponse = await update;
  expect(updateResponse.ok()).toBeTruthy();
  expect(updateResponse.request().postDataJSON().time).toBeNull();
  await page.reload();
  await expect(page.getByLabel('Activity name').first()).toHaveValue('Visit the Citadel');
  await expect(page.getByLabel('Time').first()).toHaveValue('');
});
