import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('profile changes persist and a password change ends the session', async ({ page }) => {
  const email = `profile-${randomUUID()}@example.test`;
  const password = 'Traveller123!';
  expect(
    (
      await page.request.post('/api/auth/register', {
        data: { name: 'Test Traveller', email, password, acceptTerms: true },
      })
    ).ok(),
  ).toBeTruthy();
  expect((await page.request.post('/api/auth/login', { data: { email, password } })).ok()).toBeTruthy();
  await page.goto('/account');
  await page.getByLabel('Full name').filter({ visible: true }).fill('Updated Traveller');
  const phone = page.getByLabel('Phone').filter({ visible: true });
  await phone.fill('+201001234567');
  await page.getByLabel('Preferred currency').filter({ visible: true }).selectOption('EGP');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Full name').filter({ visible: true })).toHaveValue('Updated Traveller');
  await expect(page.getByLabel('Preferred currency').filter({ visible: true })).toHaveValue('EGP');
  await expect(phone).toHaveValue('+201001234567');
  await phone.fill('');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved')).toBeVisible();
  await page.reload();
  await expect(phone).toHaveValue('');
  await page.getByRole('button', { name: 'Deactivate account' }).click();
  await page.getByRole('button', { name: 'Go back' }).click();
  await page.getByRole('link', { name: 'Change password', exact: true }).last().click();
  await page.getByLabel('Current password').filter({ visible: true }).fill(password);
  await page.getByLabel('New password').filter({ visible: true }).fill('Changed123!');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
});
