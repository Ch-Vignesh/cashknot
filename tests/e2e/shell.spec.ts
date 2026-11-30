import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { gotoApp, startLoggedIn } from './session.ts';

/**
 * Milestone 1 is done when the empty app moves between the three layouts as
 * the window is resized. Widths come from the spec's "Layout rules".
 */

type Layout = 'bottom bar' | 'rail' | 'sidebar';

const WIDTHS: ReadonlyArray<[number, Layout]> = [
  [360, 'bottom bar'],
  [390, 'bottom bar'],
  [768, 'rail'],
  [1024, 'sidebar'],
  [1280, 'sidebar'],
  [1440, 'sidebar'],
  [1920, 'sidebar'],
];

async function detectLayout(page: Page): Promise<Layout> {
  const nav = page.getByRole('navigation', { name: 'Main' });
  const box = await nav.boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error('Navigation is not visible');
  if (box.y > viewport.height / 2) return 'bottom bar';
  return box.width < 120 ? 'rail' : 'sidebar';
}

async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.beforeEach(async ({ page }) => {
  await startLoggedIn(page);
});

test.describe('responsive shell', () => {
  for (const [width, layout] of WIDTHS) {
    test(`shows the ${layout} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await gotoApp(page);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await detectLayout(page)).toBe(layout);
      await expectNoSidewaysScroll(page);

      const accounts = page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: 'Accounts' });
      if (layout === 'bottom bar') {
        await expect(accounts).toBeHidden();
        const card = page.getByRole('region', { name: 'This month' });
        await expect(card.getByRole('link', { name: 'Accounts' })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Profile and settings' })).toBeVisible();
      } else {
        await expect(accounts).toBeVisible();
      }
    });
  }

  test('follows the window as it is resized live', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await gotoApp(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await detectLayout(page)).toBe('bottom bar');

    await page.setViewportSize({ width: 800, height: 900 });
    await expect.poll(() => detectLayout(page)).toBe('rail');

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect.poll(() => detectLayout(page)).toBe('sidebar');

    await page.setViewportSize({ width: 390, height: 900 });
    await expect.poll(() => detectLayout(page)).toBe('bottom bar');
  });

  test('moves between screens', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoApp(page);
    const nav = page.getByRole('navigation', { name: 'Main' });
    await nav.getByRole('link', { name: 'Calendar' }).click();
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(page.getByRole('region', { name: 'Month grid' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Calendar' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

test.describe('accessibility', () => {
  for (const width of [390, 1280]) {
    test(`Home has no axe violations at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await gotoApp(page);
      // Wait for the data so the scan covers the empty state too.
      await expect(page.getByText('Start with your first entry')).toBeVisible();
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }
});

test('serves the iPhone widget script next to the site', async ({ page }) => {
  const res = await page.request.get('./widget/cashknot-widget.js');
  expect(res.status()).toBe(200);
  const code = await res.text();
  expect(code.startsWith('/* CASHKNOT_WIDGET v1 */')).toBe(true);
  expect(code).toContain('module.exports = CashKnotWidget;');
});
