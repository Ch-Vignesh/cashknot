import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../db/defaults';
import { fakeAuth, renderWithAuth } from '../../test/auth';
import { ImportNotesPage } from './ImportNotesPage';

const NOTES = `october
01-10-2026
120 - eggs - D
2.5 - CB - C
04
1500 - Fuel - CC - D
95 - paypal - D
29 - game purchase`;

function renderPage() {
  const user = userEvent.setup();
  const utils = renderWithAuth([{ path: '/', element: <ImportNotesPage /> }], {
    auth: fakeAuth({ configured: false, status: 'signed-out', user: null }),
    data: { settings: { ...DEFAULT_SETTINGS, onboarded: true } },
  });
  return { user, ...utils };
}

async function paste(text: string) {
  // fireEvent: typing hundreds of characters with userEvent is slow.
  fireEvent.change(await screen.findByLabelText('Paste one month or several'), {
    target: { value: text },
  });
}

describe('Import from notes', () => {
  it('reads notes, lets one be changed, then imports them', async () => {
    const { user, backend } = renderPage();
    await paste(NOTES);
    await user.click(screen.getByRole('button', { name: 'Read notes' }));

    expect(screen.getByText('October 2026')).toBeInTheDocument();
    expect(screen.getByText('5 entries: ₹1,744 out, ₹2.50 in')).toBeInTheDocument();
    expect(screen.getByLabelText('Only the 2 to check')).toBeInTheDocument();

    // PayPal was a guess: make it Bills.
    await user.selectOptions(screen.getByRole('combobox', { name: 'What Paypal is' }), 'tag:Bills');
    // And leave the game out.
    await user.click(screen.getByRole('checkbox', { name: /Import Game purchase/ }));

    await user.click(screen.getByRole('button', { name: 'Import 4 entries' }));
    expect(
      await screen.findByText('Imported 4 entries, with new accounts: Bank, Credit card.'),
    ).toBeInTheDocument();

    const { entries, accounts, tags } = backend!.snapshot;
    expect(entries).toHaveLength(4);
    expect(accounts.map((a) => a.name).sort()).toEqual(['Bank', 'Credit card']);
    const bills = tags.find((t) => t.name === 'Bills')!.id;
    expect(entries.find((e) => e.title === 'Paypal')).toMatchObject({
      kind: 'spent',
      tagIds: [bills],
    });
    expect(entries.find((e) => e.kind === 'received')).toMatchObject({
      receivedType: 'cashback',
      amountPaise: 250,
    });
  });

  it('leaves out entries already imported when the same notes are pasted again', async () => {
    const { user } = renderPage();
    await paste(NOTES);
    await user.click(screen.getByRole('button', { name: 'Read notes' }));
    await user.click(screen.getByRole('button', { name: 'Import 5 entries' }));
    await screen.findByText(/Imported 5 entries/);

    await paste(NOTES);
    await user.click(screen.getByRole('button', { name: 'Read notes' }));
    expect(screen.getByText(/5 already in CashKnot/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import 0 entries' })).toBeDisabled();
    const list = screen.getByRole('region', { name: 'Entries' });
    expect(within(list).getAllByText('Already in CashKnot')).toHaveLength(5);
  });

  it('lists the lines it couldn’t read', async () => {
    const { user } = renderPage();
    await paste(`D=Debit\n100 - tea - D\nOctober\n01-10-2026\n60 - curd - D`);
    await user.click(screen.getByRole('button', { name: 'Read notes' }));
    await user.click(screen.getByText('2 lines not read'));
    expect(screen.getByText('Line 2: “100 - tea - D” · No date above this line')).toBeVisible();
  });
});
