// Owner: Member 1. GEN-01: the notifications bell and page, on the in-memory, seeded backend (never Atlas).
// A fresh traveller is suspended and reactivated by an admin, which sends them two real notifications
// (ACC-16), so the test never depends on another test's data.
import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const seedPassword = process.env.E2E_SEED_PASSWORD ?? 'Travel2026!';
const password = 'Traveller123!';

/** Registers a traveller and returns their email and account id. */
async function newTraveller(request: APIRequestContext): Promise<{ email: string; id: string }> {
  const email = `notifications-${randomUUID()}@example.test`;
  const res = await request.post('/api/auth/register', { data: { name: 'Notified Traveller', email, password, acceptTerms: true } });
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  return { email, id: body.id ?? body._id };
}

test('a guest is sent to log in and comes back to their notifications', async ({ page }) => {
  await page.goto('/notifications');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fnotifications$/);
});

test('a traveller sees the unread count, opens their notifications and marks one as read', async ({ page, request }) => {
  const traveller = await newTraveller(request);

  // The admin uses the separate `request` context, so its cookies never reach the traveller's browser.
  expect((await request.post('/api/auth/login', { data: { email: 'admin1@travel.test', password: seedPassword } })).ok()).toBeTruthy();
  expect((await request.patch(`/api/admin/accounts/${traveller.id}/suspend`)).ok()).toBeTruthy();
  expect((await request.patch(`/api/admin/accounts/${traveller.id}/reactivate`)).ok()).toBeTruthy();

  expect((await page.request.post('/api/auth/login', { data: { email: traveller.email, password } })).ok()).toBeTruthy();
  await page.goto('/');

  const bell = page.getByRole('link', { name: 'Notifications, 2 unread' });
  await expect(bell).toBeVisible();
  await bell.click();

  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(page.getByText('2 unread')).toBeVisible();
  await expect(page.getByText('Account suspended')).toBeVisible();
  await expect(page.getByText('Account reactivated')).toBeVisible();

  await page.getByRole('button', { name: 'Mark "Account reactivated" as read' }).click();
  await expect(page.getByText('1 unread')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Notifications, 1 unread' })).toBeVisible();

  await page.getByRole('link', { name: 'Unread (1)' }).click();
  await expect(page).toHaveURL(/filter=unread/);
  await expect(page.getByText('Account suspended')).toBeVisible();
  await expect(page.getByText('Account reactivated')).toHaveCount(0);
});
