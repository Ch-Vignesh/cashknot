import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { startLoggedIn } from './session.ts';

/**
 * The spec's browser tests: add an expense, add a transfer, add an entry
 * from a calendar day, export then import, and reload with the network off.
 * Plus the pop-up, Hide amounts, dark mode and wide windows.
 */

async function setUp(page: Page, accounts = ['SBI', 'Federal Bank', 'Credit card']) {
  const fake = await startLoggedIn(page);
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Let’s set up your accounts' })).toBeVisible();
  for (const name of accounts) await page.getByRole('button', { name, exact: true }).click();
  await page.getByLabel('Monthly budget (optional, ₹)').fill('30000');
  await page.getByRole('button', { name: 'Start using CashKnot' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  return fake;
}

/** Sample month, with today pinned to the design's 11 Nov 2026. */
async function setUpSample(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-11T10:00:00+05:30'));
  await startLoggedIn(page);
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('./');
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.getByRole('button', { name: 'Explore with sample data' }).click();
  await expect(page.getByRole('region', { name: 'This month' })).toContainText('₹10,559');
}

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

test('phone: add an expense in the pop-up and see every figure update', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setUp(page);
  await expect(page.getByText('Start with your first entry')).toBeVisible();

  await page.getByRole('link', { name: 'Add', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'New entry' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Amount')).toBeFocused();
  await expectNoAxeViolations(page);

  await dialog.getByLabel('Amount').fill('340');
  await dialog.getByLabel('What was it for?').fill('Swiggy');
  await dialog.getByRole('button', { name: /More details/ }).click();
  await dialog
    .getByRole('group', { name: 'Paid from' })
    .getByRole('button', { name: 'Credit card' })
    .click();
  await dialog.getByRole('group', { name: 'Tags' }).getByRole('button', { name: 'Food' }).click();
  await dialog.getByRole('button', { name: 'Save expense' }).click();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('Actually spent')).toBeVisible();
  await expect(page.getByRole('link', { name: /Swiggy/ })).toBeVisible();
  await expect(page.getByText('1% of ₹30,000 budget')).toBeVisible();
  await expectNoAxeViolations(page);

  // Tap it to edit, then delete with Undo.
  await page.getByRole('link', { name: /Swiggy/ }).click();
  const edit = page.getByRole('dialog', { name: 'Edit entry' });
  await expect(edit.getByLabel('Amount')).toHaveValue('340');
  await edit.getByRole('button', { name: 'Delete entry' }).click();
  await expect(page.getByText('Deleted “Swiggy”')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('link', { name: /Swiggy/ })).toBeVisible();
});

test('desktop: Quick add a transfer, which never counts as spending', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setUp(page);

  const quickAdd = page.getByRole('region', { name: 'Quick add' });
  await quickAdd.getByLabel('Amount').fill('500');
  await quickAdd.getByLabel('What was it for?').fill('Dinner');
  await quickAdd.getByLabel('What was it for?').press('Enter');
  await expect(quickAdd.getByText('Saved “Dinner”. Ready for the next one.')).toBeVisible();

  await quickAdd.getByRole('button', { name: 'Transfer' }).click();
  await quickAdd.getByLabel('Amount').fill('5000');
  await quickAdd.getByLabel('From').selectOption({ label: 'SBI' });
  await quickAdd.getByLabel('To').selectOption({ label: 'Credit card' });
  await expect(quickAdd.getByText(/^Bill payment/)).toBeVisible();
  await quickAdd.getByRole('button', { name: 'Save transfer' }).click();

  const table = page.getByRole('table');
  await expect(table.getByRole('row', { name: /Transfer.*SBI → Credit card/ })).toBeVisible();
  await expect(table.getByText('Not spending')).toBeVisible();
  // Actually spent is still just the dinner: a card bill payment isn't spending.
  await expect(page.getByRole('region', { name: 'This month' })).toContainText('₹500');
  await expectNoAxeViolations(page);
});

test('calendar: add to a day in a pop-up, staying on the calendar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.clock.setFixedTime(new Date('2026-11-11T10:00:00+05:30'));
  await setUp(page);

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Calendar' })
    .click();
  await page.getByRole('button', { name: /^5 November.*nothing logged/i }).click();
  await expect(
    page.getByText('Missed something? Add it to this day and every total updates.'),
  ).toBeVisible();
  await expectNoAxeViolations(page);

  await page.getByRole('link', { name: 'Add to 5 Nov' }).click();
  const dialog = page.getByRole('dialog', { name: 'New entry' });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(dialog.getByLabel('When')).toHaveValue('2026-11-05');
  await expectNoAxeViolations(page);

  // Esc closes without saving; the day stays selected.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Thursday, 5 Nov' })).toBeVisible();

  // The browser's Back button closes it too.
  await page.getByRole('link', { name: 'Add to 5 Nov' }).click();
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/calendar$/);

  await page.getByRole('link', { name: 'Add to 5 Nov' }).click();
  await dialog.getByLabel('Amount').fill('120');
  await dialog.getByLabel('What was it for?').fill('Auto');
  await dialog.getByRole('button', { name: 'Save expense' }).click();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByRole('button', { name: /^5 November.*120 rupees spent/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Thursday, 5 Nov' })).toBeVisible();
});

test('hide amounts with one click, and it stays hidden after a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setUpSample(page);

  await page.getByRole('button', { name: 'Hide amounts' }).click();
  await expect(page.getByRole('region', { name: 'This month' })).not.toContainText('₹10,559');
  await expect(page.getByRole('region', { name: 'This month' })).toContainText('₹••••');
  await expect(page.locator('main')).not.toContainText(/₹\d/);

  await page.reload();
  await expect(page.getByRole('region', { name: 'This month' })).toContainText('₹••••');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await nav.getByRole('link', { name: 'Insights' }).click();
  await expect(page.getByRole('heading', { name: 'Insights' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/₹\d/);
  await nav.getByRole('link', { name: 'Calendar' }).click();
  await expect(page.getByRole('region', { name: 'Month grid' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/₹\d/);

  // H toggles it from the keyboard.
  await page.keyboard.press('h');
  await expect(page.locator('main')).toContainText('₹10,559');
});

test('phone: hide amounts from the Home card', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setUpSample(page);
  const card = page.getByRole('region', { name: 'This month' });
  await card.getByRole('button', { name: 'Hide amounts' }).click();
  await expect(card).toContainText('₹••••');
  await expect(page.locator('main')).not.toContainText(/₹\d/);
});

for (const width of [390, 1280]) {
  test(`dark mode passes accessibility and contrast checks at ${width}px`, async ({ page }) => {
    // Dark is only ever a choice made in Profile and settings.
    await page.addInitScript(() => localStorage.setItem('cashknot.theme', 'dark'));
    await page.setViewportSize({ width, height: 900 });
    await setUpSample(page);
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor))
      .toBe('rgb(18, 18, 20)');
    await expectNoAxeViolations(page);

    const nav = page.getByRole('navigation', { name: 'Main' });
    for (const screen of ['Calendar', 'Insights']) {
      await nav.getByRole('link', { name: screen }).click();
      await expect(page).toHaveURL(new RegExp(`/${screen.toLowerCase()}$`));
      await expectNoAxeViolations(page);
    }
    await page.goto('./accounts');
    await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.goto('./profile');
    await expect(page.getByRole('heading', { name: 'Profile and settings' })).toBeVisible();
    await expectNoAxeViolations(page);
  });
}

test('stays light on a dark device; Dark is a choice in Profile and settings', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await setUpSample(page);
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await expect.poll(bg).toBe('rgb(243, 244, 250)');

  await page.goto('./profile');
  await page.getByLabel('Appearance').selectOption('dark');
  await expect.poll(bg).toBe('rgb(18, 18, 20)');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Profile and settings' })).toBeVisible();
  await expect.poll(bg).toBe('rgb(18, 18, 20)');

  await page.getByLabel('Appearance').selectOption('light');
  await expect.poll(bg).toBe('rgb(243, 244, 250)');
  await expectNoAxeViolations(page);
});

test('wide windows: the content fills the space next to the sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 });
  await setUpSample(page);
  const content = await page.locator('main > div').boundingBox();
  // 1920 − 240 sidebar = 1680; allow for the page padding.
  expect(content?.width ?? 0).toBeGreaterThan(1580);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('export a backup, delete everything, then import it back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setUp(page);
  page.on('dialog', (dialog) => dialog.accept());

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Accounts' })
    .click();
  await page.getByRole('link', { name: /Backup and data/ }).click();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('Sample data loaded.')).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Full backup (JSON)' }).click();
  const download = await downloadPromise;
  const file = await download.path();
  const json = JSON.parse(await readFile(file, 'utf8'));
  expect(json).toMatchObject({ app: 'cashknot', schemaVersion: 1 });
  const entryCount = json.data.entries.filter(
    (e: { deletedAt: string | null }) => e.deletedAt === null,
  ).length;

  await page.getByRole('button', { name: 'Delete all data' }).click();
  await expect(page.getByText('All data deleted.')).toBeVisible();
  await expect(page.getByText(/In your account \(0 entries\)/)).toBeVisible();

  await page.getByLabel('Choose a CashKnot JSON backup').setInputFiles(file);
  await expect(page.getByText(`${entryCount} entries, 8 accounts`)).toBeVisible();
  await page.getByRole('button', { name: 'Replace mine' }).click();
  await expect(page.getByText('Backup restored.')).toBeVisible();
  await expect(
    page.getByText(new RegExp(`In your account \\(${entryCount} entries\\)`)),
  ).toBeVisible();
});

test('works offline: saves wait on the device, the app reopens, and it syncs when back', async ({
  page,
  context,
}) => {
  const fake = await setUp(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();

  // Offline, a save stays on screen and waits on the device.
  await context.setOffline(true);
  fake.offline = true;
  await page.getByRole('link', { name: 'Add entry' }).click();
  const dialog = page.getByRole('dialog', { name: 'New entry' });
  await dialog.getByLabel('Amount').fill('60');
  await dialog.getByLabel('What was it for?').fill('Curd');
  await dialog.getByRole('button', { name: 'Save expense' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('link', { name: /Curd/ })).toBeVisible();
  const badge = page.getByRole('status').filter({ hasText: /waiting to sync/ });
  await expect(badge).toContainText('Offline');
  expect(fake.rows('entries')).toEqual([]);

  // The installed app reopens offline, from what this device saved.
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Curd/ })).toBeVisible();
  await expect(badge).toBeVisible();

  // Back online: it syncs by itself and says so.
  fake.offline = false;
  await context.setOffline(false);
  await expect(page.getByText(/^Synced \d+ changes? made offline\.$/)).toBeVisible();
  await expect(badge).toBeHidden();
  expect(fake.rows('entries')).toEqual([
    expect.objectContaining({ title: 'Curd', amount_paise: 6000 }),
  ]);
});

test('desktop shortcuts: N jumps to Quick add, arrows change month', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setUpSample(page);
  await page.locator('body').click({ position: { x: 600, y: 20 } });
  await page.keyboard.press('n');
  await expect(page.getByRole('region', { name: 'Quick add' }).getByLabel('Amount')).toBeFocused();
  await page.locator('body').click({ position: { x: 600, y: 20 } });
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading', { name: 'October 2026' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'November 2026' })).toBeVisible();
});

test('import from notes: paste, check, import, then see it in Insights', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const fake = await setUp(page);
  await page.goto('./accounts/import-notes');
  await page
    .getByLabel('Paste one month or several')
    .fill(
      [
        'october',
        '01-10-2026',
        '120 - eggs - D',
        '2.5 - CB - C',
        '96072 - salary - C',
        '1000 - sent to ravi - D',
        '04',
        '1500 - Fuel - CC - D',
        '60000 - savings - CUB bank - No C/D',
        '500 - apay wallet - D',
        '500 - Apay wallet - C',
      ].join('\n'),
    );
  await page.getByRole('button', { name: 'Read notes' }).click();
  await expect(page.getByText('October 2026')).toBeVisible();
  await expect(page.getByLabel('CC (credit card)')).toHaveValue('Credit card');
  await expectNoAxeViolations(page);

  await page.getByRole('button', { name: 'Import 7 entries' }).click();
  await expect(
    page.getByText('Imported 7 entries, with new accounts: Bank, CUB, Amazon Pay Wallet.'),
  ).toBeVisible();
  expect(fake.rows('entries')).toHaveLength(7);
  expect(fake.rows('tags').map((t) => t.name)).toContain('Family & friends');

  await page.goto('./insights');
  const header = page.locator('header');
  while (!(await header.getByText('Oct 2026').isVisible())) {
    await page.getByRole('button', { name: 'Previous month' }).click();
  }
  const moneyIn = page.getByRole('heading', { name: 'Money in' }).locator('..').locator('..');
  await expect(moneyIn).toContainText('Salary');
  await expect(moneyIn).toContainText('Cashback');
});
