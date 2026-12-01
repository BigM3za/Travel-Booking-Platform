// Owner: Member 8. Main workflows of the blog (BLG-01 to BLG-09) and moderation (GEN-09, GEN-10), against the
// real backend on the in-memory, seeded database (never Atlas).
import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const PASSWORD = process.env.E2E_SEED_PASSWORD ?? 'Travel2026!';

async function login(request: APIRequestContext, email: string) {
  const response = await request.post('/api/auth/login', { data: { email, password: PASSWORD } });
  expect(response.ok(), `log in as ${email}`).toBeTruthy();
}

async function logout(request: APIRequestContext) {
  await request.post('/api/auth/logout');
}

test('a traveller writes and publishes a post, finds it, likes it and comments on it', async ({ page }) => {
  const marker = randomUUID().slice(0, 8);
  const title = `Sunrise at Karnak ${marker}`;
  await login(page.request, 'user1@travel.test');

  await page.goto('/blog/new');
  // The page streams a hidden copy of the form outside <main> while it hydrates: use the visible one.
  const main = page.getByRole('main');
  await main.getByLabel('Title').fill(title);
  await main.getByLabel('Your story').fill('We reached Karnak Temple before sunrise.\n\nThe light on the columns was unforgettable.');
  await main.getByLabel('Tags').fill('Egypt, Luxor, egypt');
  await expect(main.getByText('Saved as: #egypt #luxor (2/5)')).toBeVisible();
  await main.getByRole('button', { name: 'Publish' }).click();

  await expect(page).toHaveURL(/\/blog\/[a-f0-9]{24}$/);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.getByRole('link', { name: '#luxor' })).toBeVisible();

  // BLG-06: like, then the count follows the backend.
  await page.getByRole('button', { name: 'Like', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Liked' })).toBeVisible();
  await expect(page.getByText('1 like', { exact: true })).toBeVisible();

  // BLG-05: an empty comment is refused in the browser, a real one appears.
  await page.getByRole('button', { name: 'Post comment' }).click();
  await expect(page.getByText('Write something first')).toBeVisible();
  await page.getByLabel('Add a comment').fill('Go early, it gets hot by 10.');
  await page.getByRole('button', { name: 'Post comment' }).click();
  await expect(page.getByRole('article', { name: 'Comment by Sara Demo' })).toContainText('Go early, it gets hot by 10.');

  // BLG-09: the keyword search finds it; BLG-03: it is in My posts as Published.
  await page.goto(`/blog?q=${marker}`);
  await expect(page.getByRole('link', { name: title })).toBeVisible();
  await page.goto('/blog/mine?status=published');
  await expect(page.getByRole('link', { name: title })).toBeVisible();
});

test('a report is reviewed by an admin, and the hidden post leaves the public blog but not its author', async ({ page }) => {
  const marker = randomUUID().slice(0, 8);
  const title = `Cheap souvenirs ${marker}`;
  const reason = `Advertising a shop, not a travel story (${marker}).`;
  // The author publishes through the API (the editor is covered by the test above).
  await login(page.request, 'user1@travel.test');
  const created = await page.request.post('/api/posts', { data: { title, body: 'Visit my shop, best prices!', status: 'PUBLISHED' } });
  expect(created.ok()).toBeTruthy();
  const { _id: postId } = (await created.json()) as { _id: string };
  await logout(page.request);

  // GEN-09: another traveller reports it with a reason.
  await login(page.request, 'user2@travel.test');
  await page.goto(`/blog/${postId}`);
  await page.getByRole('button', { name: 'Report post' }).click();
  const dialog = page.getByRole('dialog', { name: 'Report this post' });
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(dialog.getByText('Tell us why you are reporting this')).toBeVisible();
  await dialog.getByLabel('Reason').fill(reason);
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByRole('button', { name: 'You reported this post' })).toBeDisabled();
  await logout(page.request);

  // GEN-10: the admin hides it from the report queue, after confirming.
  await login(page.request, 'admin1@travel.test');
  await page.goto('/admin/reports?type=post');
  const row = page.getByRole('listitem').filter({ hasText: reason });
  await row.getByRole('button', { name: 'Hide post' }).click();
  const confirm = page.getByRole('dialog', { name: 'Hide this post?' });
  await confirm.getByLabel('Note for the audit log (optional)').fill('Spam');
  await confirm.getByRole('button', { name: 'Hide post' }).click();
  await expect(page.getByText('The post is now hidden from the public.')).toBeVisible();
  await page.goto('/admin/reports?status=content_hidden&type=post');
  await expect(page.getByRole('listitem').filter({ hasText: reason })).toBeVisible();
  await logout(page.request);

  // Hidden content disappears from public pages (the ISR page is refreshed at once)...
  await page.goto(`/blog/${postId}`);
  await expect(page.getByRole('heading', { name: 'Post not found' })).toBeVisible();
  // ...but its author still sees it, marked as hidden.
  await login(page.request, 'user1@travel.test');
  await page.goto(`/blog/${postId}/edit`);
  await expect(page.getByRole('main').getByText('An admin hid this post after a report.')).toBeVisible();
});
