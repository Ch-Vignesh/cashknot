import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { gotoApp, startLoggedIn, stubSupabase, TEST_EMAIL } from './session.ts';

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('logged out', () => {
  test.beforeEach(async ({ page }) => {
    await stubSupabase(page);
  });

  test('sends visitors to log in, then back where they were going', async ({ page }) => {
    await page.goto('./calendar');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome back' })).toBeVisible();
    await expect(page).toHaveTitle('Log in · CashKnot');
  });

  for (const width of [360, 390, 768, 1024, 1440]) {
    test(`log in screen fits and passes axe at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('./login');
      await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
      await expectNoSidewaysScroll(page);
      await expectNoAxeViolations(page);
    });
  }

  test('sign up checks the password rules and matching passwords', async ({ page }) => {
    await page.goto('./signup');
    await page.getByLabel('Email', { exact: true }).fill('new@example.com');
    await page.getByLabel('Password', { exact: true }).fill('rupee');
    await expect(page.getByRole('list', { name: 'Password rules' })).toContainText(
      'An uppercase letter',
    );
    await page.getByLabel('Password', { exact: true }).fill('Rupee2026');
    await page.getByLabel('Confirm password').fill('Rupee2027');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText("Passwords don't match.")).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('forgot password moves between screens and keeps the email', async ({ page }) => {
    await page.goto('./login');
    await page.getByLabel('Email').fill('me@example.com');
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
    await expect(page.getByLabel('Email')).toHaveValue('me@example.com');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Send again in \d+s/ })).toBeDisabled();
    await expectNoAxeViolations(page);
  });

  test('an expired reset link says so', async ({ page }) => {
    await page.goto(
      './reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
    );
    await expect(page.getByRole('heading', { name: 'This link has expired' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Send a new link' })).toBeVisible();
  });
});

test.describe('logged in', () => {
  test('stays logged in across reloads, then logs out', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await startLoggedIn(page);
    await gotoApp(page);
    await expect(page.getByText(TEST_EMAIL)).toBeVisible();

    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();

    // The sidebar's profile link leads to Profile and settings, where Log out is.
    await page.getByRole('link', { name: new RegExp(TEST_EMAIL) }).click();
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("You've logged out.")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('cashknot-auth'))).toBeNull();
  });

  test('phones log out from Profile and settings', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await startLoggedIn(page);
    await gotoApp(page);
    await page.getByRole('link', { name: 'Profile and settings' }).click();
    await expect(page.getByRole('heading', { name: 'Profile and settings' })).toBeVisible();
    await expect(page.getByRole('main').getByText(TEST_EMAIL)).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('a logged-in user skips the log in page', async ({ page }) => {
    await startLoggedIn(page);
    await page.goto('./login');
    await expect(page).toHaveURL(/\/$/);
  });
});
