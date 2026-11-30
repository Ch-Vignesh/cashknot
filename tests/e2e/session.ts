import type { Page } from '@playwright/test';
import { createFakeSupabase, type FakeSupabase } from '../../src/test/fakeSupabase.ts';

/**
 * Browser tests run without a real Supabase project. The build points at
 * SUPABASE_TEST_URL (see playwright.config.ts). Data requests are answered by
 * an in-memory stand-in for the database (src/test/fakeSupabase.ts); other
 * requests get an empty 200, and a saved session in localStorage stands in
 * for logging in.
 */
export const SUPABASE_TEST_URL = 'http://127.0.0.1:54321';
export const TEST_EMAIL = 'e2e@example.com';
export const TEST_USER_ID = '00000000-0000-4000-8000-000000000001';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
};

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

export async function stubSupabase(page: Page, fake?: FakeSupabase) {
  await page.route(`${SUPABASE_TEST_URL}/**`, (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (fake && request.url().includes('/rest/v1/')) {
      if (fake.offline) return route.abort('internetdisconnected');
      const res = fake.handle({
        method: request.method(),
        url: request.url(),
        body: request.postData(),
      });
      return route.fulfill({
        status: res.status,
        headers: { ...CORS, 'Content-Type': 'application/json' },
        body: res.body,
      });
    }
    return route.fulfill({
      status: 200,
      headers: { ...CORS, 'Content-Type': 'application/json' },
      body: '{}',
    });
  });
}

/**
 * Opens the app as an already logged-in user, as after "Keep me logged in".
 * Returns the stand-in database, which starts like a new account's.
 */
export async function startLoggedIn(page: Page): Promise<FakeSupabase> {
  const fake = createFakeSupabase();
  fake.addUser(TEST_USER_ID);
  await stubSupabase(page, fake);
  // Checks see the finished state, not a fade-in (the app honours this setting).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: TEST_USER_ID,
    aud: 'authenticated',
    role: 'authenticated',
    email: TEST_EMAIL,
    app_metadata: { provider: 'email' },
    user_metadata: {},
    identities: [],
    created_at: '2026-11-28T00:00:00Z',
  };
  const accessToken = [
    base64url({ alg: 'HS256', typ: 'JWT' }),
    base64url({ sub: user.id, email: TEST_EMAIL, role: 'authenticated', exp: now + 3600 }),
    'signature',
  ].join('.');
  const session = {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: 'e2e-refresh-token',
    user,
  };
  await page.addInitScript((value) => {
    localStorage.setItem('cashknot.remember', '1');
    localStorage.setItem('cashknot-auth', value);
  }, JSON.stringify(session));
  return fake;
}

/**
 * Opens a page of the app. A fresh browser starts on first-run setup, so
 * that's skipped first.
 */
export async function gotoApp(page: Page, path = './') {
  await page.goto(path);
  const welcome = page.getByRole('button', { name: 'Skip for now' });
  const nav = page.getByRole('navigation', { name: 'Main' });
  await welcome.or(nav).first().waitFor();
  if (await welcome.isVisible()) {
    await welcome.click();
    await nav.waitFor();
    if (path !== './' && path !== '/') await page.goto(path);
  }
}
