// Owner: Member 1 (Team Leader). ITN-20, ITN-21, GEN-10, ACC-12, A-69, A-701: /explore/[id] is ISR (cached for
// up to 60 s), and every change that must show at once drops the cached copy: the owner making the itinerary
// private, an admin hiding or unhiding it, and the owner deactivating their account (which also refreshes their
// cached posts and author page). Runs on the production build against the in-memory backend (npm run e2e).
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const SEED_PASSWORD = process.env.E2E_SEED_PASSWORD ?? 'Travel2026!';
const PASSWORD = 'Traveller123!';

async function login(request: APIRequestContext, email: string, password = SEED_PASSWORD) {
  const response = await request.post('/api/auth/login', { data: { email, password } });
  expect(response.ok(), `log in as ${email}`).toBeTruthy();
}

/** A fresh traveller, logged in on `request`. */
async function newTraveller(request: APIRequestContext, marker: string): Promise<string> {
  const email = `isr-${marker}@example.test`;
  const registered = await request.post('/api/auth/register', {
    data: { name: `Isr Traveller ${marker}`, email, password: PASSWORD, acceptTerms: true },
  });
  expect(registered.ok()).toBeTruthy();
  await login(request, email, PASSWORD);
  const me = await request.get('/api/auth/me');
  return ((await me.json()) as { id: string }).id;
}

async function publicItinerary(request: APIRequestContext, title: string): Promise<string> {
  const created = await request.post('/api/itineraries', { data: { title, countries: ['EG'], startDate: '2030-08-01' } });
  expect(created.ok()).toBeTruthy();
  const { _id: id } = (await created.json()) as { _id: string };
  expect((await request.post(`/api/itineraries/${id}/days`, { data: { cityId: 'cairo' } })).ok()).toBeTruthy();
  expect((await request.patch(`/api/itineraries/${id}`, { data: { visibility: 'PUBLIC' } })).ok()).toBeTruthy();
  return id;
}

async function guestPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

/** The next server function call (a POST with a Next-Action header), such as a page-cache refresh. */
function serverFunctionCall(page: Page) {
  return page.waitForResponse((response) => response.request().method() === 'POST' && Boolean(response.request().headers()['next-action']));
}

test('the public itinerary page is cached, and making it private in the editor removes it at once', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const marker = randomUUID().slice(0, 8);
  const title = `Isr Nile ${marker}`;
  await newTraveller(page.request, marker);
  const id = await publicItinerary(page.request, title);

  const guest = await guestPage(browser);
  await guest.goto(`/explore/${id}`);
  await expect(guest.getByRole('heading', { name: title })).toBeVisible();

  // A change made straight through the API refreshes nothing: the cached copy is still served (ISR).
  expect((await page.request.patch(`/api/itineraries/${id}`, { data: { title: `${title} renamed` } })).ok()).toBeTruthy();
  await guest.reload();
  await expect(guest.getByRole('heading', { name: title, exact: true })).toBeVisible();

  // Making it private in the editor drops the cached copy, so the next visitor gets "not found" at once.
  await page.goto(`/itineraries/${id}/edit`);
  const save = page.getByRole('button', { name: 'Save trip details' }).filter({ visible: true });
  await expect(save).toBeEnabled();
  const sharing = save.locator('xpath=ancestor::form').getByLabel('Sharing', { exact: true });
  await sharing.selectOption('PRIVATE');
  const update = page.waitForResponse((response) => response.request().method() === 'PATCH' && new URL(response.url()).pathname === `/api/itineraries/${id}`);
  const refreshed = serverFunctionCall(page);
  await save.click();
  expect((await update).ok()).toBeTruthy();
  expect((await refreshed).ok()).toBeTruthy();
  await expect(sharing).toHaveValue('PRIVATE');
  await expect(page.getByRole('status').filter({ hasText: 'could not be refreshed' })).toHaveCount(0);
  await guest.reload();
  await expect(guest.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('an admin hiding and unhiding a reported itinerary updates its cached public page at once', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const marker = randomUUID().slice(0, 8);
  const title = `Isr Hidden ${marker}`;
  const reason = `Not a real trip plan (${marker}).`;
  await newTraveller(page.request, marker);
  const id = await publicItinerary(page.request, title);
  await page.request.post('/api/auth/logout');

  const guest = await guestPage(browser);
  await guest.goto(`/explore/${id}`);
  await expect(guest.getByRole('heading', { name: title })).toBeVisible();

  await login(page.request, 'user2@travel.test');
  const reported = await page.request.post('/api/reports', { data: { targetType: 'ITINERARY', targetId: id, reason } });
  expect(reported.ok()).toBeTruthy();
  await page.request.post('/api/auth/logout');

  await login(page.request, 'admin1@travel.test');
  await page.goto('/admin/reports?type=itinerary');
  await page.getByRole('listitem').filter({ hasText: reason }).getByRole('button', { name: 'Hide itinerary' }).click();
  const hidden = serverFunctionCall(page);
  await page.getByRole('dialog', { name: 'Hide this itinerary?' }).getByRole('button', { name: 'Hide itinerary' }).click();
  await expect(page.getByText('The itinerary is now hidden from the public.')).toBeVisible();
  // The toast appears before the page-cache refresh call returns: wait for that call.
  expect((await hidden).ok()).toBeTruthy();
  await guest.reload();
  await expect(guest.getByRole('heading', { name: 'Page not found' })).toBeVisible();

  await page.goto('/admin/reports?status=content_hidden&type=itinerary');
  await page.getByRole('listitem').filter({ hasText: reason }).getByRole('button', { name: 'Unhide itinerary' }).click();
  const visible = serverFunctionCall(page);
  await page.getByRole('dialog', { name: 'Unhide this itinerary?' }).getByRole('button', { name: 'Unhide itinerary' }).click();
  await expect(page.getByText('The itinerary is visible again.')).toBeVisible();
  expect((await visible).ok()).toBeTruthy();
  await guest.reload();
  await expect(guest.getByRole('heading', { name: title })).toBeVisible();
});

test('deactivating an account removes its cached itineraries, posts and author page at once', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const marker = randomUUID().slice(0, 8);
  const title = `Isr Farewell ${marker}`;
  const userId = await newTraveller(page.request, marker);
  const itineraryId = await publicItinerary(page.request, title);
  const post = await page.request.post('/api/posts', { data: { title: `Isr post ${marker}`, body: 'A short story.', status: 'PUBLISHED' } });
  expect(post.ok()).toBeTruthy();
  const { _id: postId } = (await post.json()) as { _id: string };

  const guest = await guestPage(browser);
  await guest.goto(`/explore/${itineraryId}`);
  await expect(guest.getByRole('heading', { name: title })).toBeVisible();
  await guest.goto(`/blog/${postId}`);
  await expect(guest.getByRole('heading', { name: `Isr post ${marker}` })).toBeVisible();
  await guest.goto(`/authors/${userId}`);
  await expect(guest.getByRole('heading', { name: `Isr Traveller ${marker}` })).toBeVisible();

  await page.goto('/account');
  await page.getByRole('button', { name: 'Deactivate account' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Deactivate account' }).click();
  await expect(page).toHaveURL(/\/login$/);

  await guest.goto(`/explore/${itineraryId}`);
  await expect(guest.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await guest.goto(`/blog/${postId}`);
  await expect(guest.getByRole('heading', { name: 'Post not found' })).toBeVisible();
  await guest.goto(`/authors/${userId}`);
  await expect(guest.getByRole('heading', { name: 'Author not found' })).toBeVisible();
});

test('the proxy redirects a GET to a private page to /login even when it carries a Next-Action header', async ({ playwright, baseURL }) => {
  // A fresh request context: no login cookies.
  const guest = await playwright.request.newContext({ baseURL });
  const response = await guest.get('/account', { headers: { 'Next-Action': 'not-a-real-action' }, maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(new URL(response.headers().location!, baseURL).pathname).toBe('/login');
  await guest.dispose();
});
