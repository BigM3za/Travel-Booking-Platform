// Owner: Member 7. ITN-01, ITN-03, ITN-05, ITN-10, ITN-26: plan a trip and search for its flights.
import { expect, test } from '@playwright/test';

const password = process.env.E2E_SEED_PASSWORD ?? 'Travel2026!';
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

test('a traveller plans an itinerary and searches for flights to its first city', async ({ page }) => {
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
  const startDate = day(20);
  await page.getByLabel('First day').fill(startDate);
  await page.getByRole('button', { name: 'Create itinerary' }).click();
  await expect(page).toHaveURL(/\/itineraries\/[a-f\d]{24}$/);

  await page.getByRole('link', { name: 'Edit itinerary' }).click();
  await page.getByLabel('City').last().selectOption('cairo');
  await page.getByRole('button', { name: 'Add day' }).click();
  await expect(page.getByRole('heading', { name: 'Day 1' })).toBeVisible();
  await expect(page.locator('#flight-search').getByLabel('Departure airport')).toBeVisible();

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

  await test.step('search one way and select a round trip with the shared flight UI', async () => {
    const addDay = page.getByRole('button', { name: 'Add day', exact: true });
    await addDay.locator('xpath=ancestor::form').getByRole('combobox', { name: 'City', exact: true }).selectOption('cairo');
    await addDay.click();
    await expect(page.getByRole('heading', { name: 'Day 2' })).toBeVisible();
    await expect(page.locator('#hotel-search').getByText(/Days 1–2/)).toBeVisible();

    const flights = page.locator('#flight-search');
    await flights.getByLabel('Departure airport').selectOption('DXB');
    await flights.getByRole('button', { name: 'Search flights to day 1' }).click();
    await expect(flights.getByRole('link', { name: /^Book: /i }).first()).toHaveAttribute('href', /\/flights\/[a-f\d]{24}\/book\?/);

    await flights.getByLabel('Trip type').selectOption('ROUND_TRIP');
    await expect(flights.getByLabel('Departure date')).toHaveValue(startDate);
    await expect(flights.getByLabel('Return date')).toHaveValue(day(21));
    await flights.getByRole('button', { name: 'Search flights to day 1' }).click();
    // The old one-way filters remain on screen while the new server results stream in.
    await expect(page).toHaveURL((url) => url.searchParams.get('tripType') === 'ROUND_TRIP');
    await expect(flights.getByRole('heading', { name: 'Choose your outbound flight' }).first()).toBeVisible();

    const filters = flights.getByRole('form', { name: 'Search flights' });
    await expect(filters).toBeVisible();
    await filters.getByLabel('Cabin', { exact: true }).selectOption('ECONOMY');
    await filters.getByRole('button', { name: 'Apply filters' }).click();
    await expect(page).toHaveURL(/cabinClass=ECONOMY/);
    await expect(flights.getByText(/flights to airports in Cairo/i)).toBeVisible();

    await flights.getByRole('link', { name: /Select: .*Economy/i }).first().click();
    await expect(flights.getByText('Your outbound flight')).toBeVisible();
    await expect(flights.getByRole('link', { name: /Book round trip:/i }).first()).toHaveAttribute('href', /\/flights\/[a-f\d]{24}\/book\?.*returnFlightId=[a-f\d]{24}&returnCabinId=[a-f\d]{24}/);
  });
});
