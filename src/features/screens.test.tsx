import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../app/AppShell';
import { appRoutes } from '../app/routes';
import {
  SAMPLE_ACCOUNTS,
  SAMPLE_ENTRIES,
  SAMPLE_REPEAT_RULES,
  SAMPLE_TAGS,
  sampleSettings,
} from '../domain/sample';
import { fakeAuth, renderWithAuth } from '../test/auth';

/**
 * The real screens with the spec's November sample and today set to
 * 11 Nov 2026, checking the exact figures from the Calculation rules table.
 */

const sample = {
  accounts: [...SAMPLE_ACCOUNTS],
  tags: [...SAMPLE_TAGS],
  entries: [...SAMPLE_ENTRIES],
  repeatRules: [...SAMPLE_REPEAT_RULES],
  settings: { ...sampleSettings(), onboarded: true },
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-11T10:00:00+05:30'));
});

afterEach(() => {
  vi.useRealTimers();
});

function renderApp(path: string) {
  const user = userEvent.setup();
  const utils = renderWithAuth([{ element: <AppShell />, children: appRoutes }], {
    path,
    data: sample,
    auth: fakeAuth({ configured: false, status: 'signed-out', user: null }),
  });
  return { user, ...utils };
}

describe('Home', () => {
  it('shows the spec’s figures for November', async () => {
    renderApp('/');
    const card = await screen.findByRole('region', { name: 'This month' });
    expect(within(card).getByText('₹10,559')).toBeInTheDocument();
    expect(
      within(card).getByText('₹11,028 spent, ₹469 back from cashback and refunds'),
    ).toBeInTheDocument();
    expect(within(card).getByText('35% of ₹30,000 budget')).toBeInTheDocument();
    expect(within(card).getByText('Day 11 of 30')).toBeInTheDocument();
    expect(within(card).getByText('₹1,751 less than this time in October')).toBeInTheDocument();
    expect(
      within(card).getByRole('img', { name: '35% of budget used, 37% of the month gone' }),
    ).toBeInTheDocument();
  });

  it('shows Where it went with the top five tags and Other', async () => {
    renderApp('/');
    const section = await screen.findByRole('region', { name: 'Where it went' });
    const rows = within(section)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(rows).toEqual([
      'Shopping₹2,4992,499 rupees',
      'Groceries₹2,1002,100 rupees',
      'Bills₹1,8601,860 rupees',
      'Food₹1,7101,710 rupees',
      'Travel₹1,3201,320 rupees',
      'Other₹1,5391,539 rupees',
    ]);
  });

  it('lists what’s coming up in the next 30 days', async () => {
    renderApp('/');
    const section = await screen.findByRole('region', { name: 'Coming up' });
    const titles = within(section)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(titles[0]).toContain('Netflix');
    expect(titles[0]).toContain('Monthly, adds itself on 14 Nov');
    expect(titles[1]).toContain('Amazon Prime');
    expect(titles[1]).toContain('Yearly, adds itself on 22 Nov');
    expect(titles.some((t) => t?.includes('Monthly savings'))).toBe(true);
  });

  it('groups entries by day with spent-only day totals; a card bill is “Not spending”', async () => {
    renderApp('/');
    const today = await screen.findByRole('region', { name: 'Today, 11 Nov' });
    expect(today.textContent).toMatch(/^Today, 11 Nov₹400/);
    const yesterday = screen.getByRole('region', { name: 'Yesterday, 10 Nov' });
    // ₹260 spent: the ₹8,400 card bill is a transfer, so it isn't in the day total.
    expect(yesterday.textContent).toMatch(/^Yesterday, 10 Nov₹260/);
    expect(within(yesterday).getByText('Not spending')).toBeInTheDocument();
    const sunday = screen.getByRole('region', { name: 'Sun, 8 Nov' });
    expect(within(sunday).getByText('Add details')).toBeInTheDocument();
  });

  it('hides every amount with one tap, and shows them again', async () => {
    const { user } = renderApp('/');
    const card = await screen.findByRole('region', { name: 'This month' });
    await user.click(within(card).getByRole('button', { name: 'Hide amounts' }));

    expect(screen.queryByText('₹10,559')).not.toBeInTheDocument();
    expect(screen.queryByText(/₹\d/)).not.toBeInTheDocument();
    expect(
      within(card).getByText('₹•••• spent, ₹•••• back from cashback and refunds'),
    ).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Hide amounts' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(window.localStorage.getItem('cashknot.hideAmounts')).toBe('1');

    await user.click(within(card).getByRole('button', { name: 'Hide amounts' }));
    expect(within(card).getByText('₹10,559')).toBeInTheDocument();
  });

  it('opens an entry in the pop-up, deletes it, and Undo brings it back', async () => {
    const { user, router } = renderApp('/');
    const today = await screen.findByRole('region', { name: 'Today, 11 Nov' });
    await user.click(within(today).getByRole('link', { name: /Swiggy/ }));

    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(router.state.location.pathname).toBe('/');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('340');
    await user.click(within(dialog).getByRole('button', { name: 'Delete entry' }));

    expect(await screen.findByText('Deleted “Swiggy”')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Today, 11 Nov' }).textContent).toMatch(
      /^Today, 11 Nov₹60/,
    );
    expect(screen.getByRole('region', { name: 'This month' })).toHaveTextContent('₹10,219');

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await vi.waitFor(() =>
      expect(screen.getByRole('region', { name: 'Today, 11 Nov' }).textContent).toMatch(
        /^Today, 11 Nov₹400/,
      ),
    );
    expect(screen.getByRole('region', { name: 'This month' })).toHaveTextContent('₹10,559');
  });
});

describe('Calendar', () => {
  it('shows the month summary, heat, missed day, today and repeats', async () => {
    renderApp('/calendar');
    expect(
      await screen.findByText('₹10,559 actually spent so far, 1 day with nothing logged'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^5 November.*nothing logged/ })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /^11 November.*400 rupees spent, today/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('button', { name: /^14 November.*199 rupees coming up/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /^22 November.*1,499 rupees coming up/ }),
    ).toBeInTheDocument();
  });

  it('opens a day, then adds to it in a pop-up without leaving the page', async () => {
    const { user, router } = renderApp('/calendar');
    await user.click(await screen.findByRole('button', { name: /^8 November/ }));
    const panel = screen.getByRole('region', { name: 'Sunday, 8 Nov' });
    expect(within(panel).getByText('₹1,450 spent')).toBeInTheDocument();

    await user.click(within(panel).getByRole('link', { name: 'Add to 8 Nov' }));
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    expect(router.state.location.pathname).toBe('/calendar');
    expect(within(dialog).getByLabelText('When')).toHaveValue('2026-11-08');

    await user.type(within(dialog).getByLabelText('Amount'), '100');
    await user.click(within(dialog).getByRole('button', { name: 'Save expense' }));

    // The <dialog> element stays in the page, closed and empty. Saving is async.
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'New entry' })).not.toBeInTheDocument(),
    );
    expect(router.state.location.pathname).toBe('/calendar');
    // Still on 8 Nov, with the new total.
    expect(
      within(screen.getByRole('region', { name: 'Sunday, 8 Nov' })).getByText('₹1,550 spent'),
    ).toBeInTheDocument();
  });

  it('offers to fill a missed day', async () => {
    const { user } = renderApp('/calendar');
    await user.click(await screen.findByRole('button', { name: /^5 November/ }));
    expect(
      screen.getByText('Missed something? Add it to this day and every total updates.'),
    ).toBeInTheDocument();
  });
});

describe('Insights', () => {
  it('shows every figure from the Calculation rules table', async () => {
    renderApp('/insights');
    expect(
      await screen.findByText('35% of ₹30,000 used, with 37% of the month gone. You’re on pace.'),
    ).toBeInTheDocument();
    expect(screen.getByText('₹19,441 left, about ₹1,023 a day until 30 Nov.')).toBeInTheDocument();
    expect(screen.getByText('₹1,751 less, 14% lower')).toBeInTheDocument();
    expect(screen.getByText('October in total: ₹27,840')).toBeInTheDocument();
    expect(screen.getByText('₹443 a month')).toBeInTheDocument();
    expect(screen.getByText('Moved to Federal Bank')).toBeInTheDocument();

    const chart = screen.getByRole('img', { name: /^Actually spent per month/ });
    expect(chart).toHaveAccessibleName(
      'Actually spent per month: June 24,300 rupees, July 26,900 rupees, August 22,150 rupees, September 29,400 rupees, October 27,840 rupees, November so far 10,559 rupees. Budget 30,000 rupees.',
    );
  });

  it('shows money in by kind, and finds the month’s entries for a tag or kind', async () => {
    const { user } = renderApp('/insights');
    const moneyIn = (await screen.findByRole('heading', { name: 'Money in' })).closest('section')!;
    expect(within(moneyIn).getByText('Cashback')).toBeInTheDocument();
    expect(within(moneyIn).getByText('Refund')).toBeInTheDocument();

    const find = screen.getByRole('region', { name: 'Find entries' });
    const show = within(find).getByLabelText('Show this month’s');
    await user.selectOptions(
      show,
      within(show).getByRole('option', { name: 'Refund (lowers spending)' }),
    );
    expect(within(find).getByText(/^1 entry: ₹349 in$/)).toBeInTheDocument();
    expect(within(find).getByText('Amazon refund')).toBeInTheDocument();

    await user.selectOptions(show, within(show).getByRole('option', { name: 'Subscriptions' }));
    expect(within(find).getByText(/^\d+ (entry|entries): ₹[\d,]+ spent$/)).toBeInTheDocument();
  });

  it('lists spending by account, adding up to Spent', async () => {
    renderApp('/insights');
    await screen.findByText('₹443 a month');
    const byAccount = screen.getByRole('heading', { name: 'By account' }).closest('section')!;
    // Name plus the visible amount (each amount also has a spoken copy for screen readers).
    const rows = within(byAccount)
      .getAllByRole('listitem')
      .map(
        (li) =>
          `${li.textContent?.split('₹')[0]}${li.querySelector('[aria-hidden="true"]:not(:empty)')?.textContent ?? ''}`,
      );
    expect(rows).toEqual([
      'Credit card₹3,338',
      'SBI₹2,560',
      'CUB₹2,160',
      'Slice₹950',
      'Amazon Pay Wallet₹860',
      'Amazon Pay Later₹620',
      'Cash₹540',
    ]);
  });
});

describe('Accounts', () => {
  it('shows this month’s spent and saved per account', async () => {
    renderApp('/accounts');
    expect(await screen.findByText('₹13,400 moved out')).toBeInTheDocument();
    expect(screen.getByText('₹5,000 moved in')).toBeInTheDocument();
    expect(screen.getByText('₹8,400 bill paid')).toBeInTheDocument();
    expect(screen.getByText('₹349 came in')).toBeInTheDocument();
  });

  it('links to Profile and settings, where the theme and preferences moved', async () => {
    renderApp('/accounts');
    const main = await screen.findByRole('main');
    expect(await within(main).findByRole('link', { name: /Profile and settings/ })).toHaveAttribute(
      'href',
      '/profile',
    );
    expect(screen.queryByLabelText('Appearance')).not.toBeInTheDocument();
  });
});
