import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

for (const provider of ['hotel', 'airline']) {
  test(`${provider} moderator receives the selected assignment and must replace their temporary password`, async ({ page }) => {
    const email = `moderator-${randomUUID()}@example.test`;
    const password = 'Temporary123!';
    expect(
      (
        await page.request.post('/api/auth/login', {
          data: { email: 'admin1@travel.test', password: process.env.E2E_SEED_PASSWORD ?? 'Travel2026!' },
        })
      ).ok(),
    ).toBeTruthy();
    await page.goto('/admin/moderators/new');
    if (provider === 'airline') {
      await page.getByRole('navigation', { name: 'Provider type' }).getByRole('link', { name: 'Airlines' }).click();
    }
    const [providerId] = await page.getByRole('combobox', { name: `Assigned ${provider}` }).selectOption({ index: 1 });
    await page.getByLabel('Full name').filter({ visible: true }).fill(`Test ${provider} moderator`);
    await page.getByLabel('Email').filter({ visible: true }).fill(email);
    await page.getByLabel('Temporary password').filter({ visible: true }).fill(password);
    await page.getByRole('button', { name: 'Create moderator' }).click();
    await expect(page.getByText(email, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Suspend', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Go back' }).click();
    await page.request.post('/api/auth/logout');
    await page.goto('/login');
    await page.getByLabel('Email').filter({ visible: true }).fill(email);
    await page.getByLabel('Password').filter({ visible: true }).fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/account\/password$/);
    await expect(page.getByText('Replace your temporary password before continuing.')).toBeVisible();
    const account = await page.request.get('/api/auth/me');
    expect(account.ok()).toBeTruthy();
    expect(await account.json()).toMatchObject({
      email,
      role: `${provider.toUpperCase()}_MODERATOR`,
      moderatorAssignment: { providerType: provider.toUpperCase(), providerId },
    });
    await page.getByLabel('Current password').filter({ visible: true }).fill(password);
    await page.getByLabel('New password').filter({ visible: true }).fill('Changed123!');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
}
