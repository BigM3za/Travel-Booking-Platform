import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('a traveller registers with consent and signs in to their requested page', async ({ page }) => {
  const email = `traveller-${randomUUID()}@example.test`;
  await page.goto('/login?returnTo=%2Faccount');
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill('Test Traveller');
  await page.getByLabel('Email', { exact: false }).fill(email);
  await page.getByLabel('Password', { exact: false }).fill('Traveller123!');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Accept the terms and privacy policy to register')).toBeVisible();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/login\?returnTo=/);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Traveller123!');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
});
