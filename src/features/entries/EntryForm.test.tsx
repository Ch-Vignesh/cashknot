import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { DEFAULT_TAGS } from '../../db/defaults';
import type { Account } from '../../domain/types';
import { renderWithAuth } from '../../test/auth';
import { EntryForm } from './EntryForm';
import { transferNote } from './entryText';

const account = (id: string, name: string, type: Account['type'], isSavings = false): Account => ({
  id,
  name,
  type,
  isSavings,
  color: '#FF8A3D',
  archived: false,
  sortOrder: 0,
});

const ACCOUNTS: Account[] = [
  { ...account('sbi', 'SBI', 'bank'), sortOrder: 0 },
  { ...account('federal', 'Federal Bank', 'bank', true), sortOrder: 1 },
  { ...account('card', 'Credit card', 'credit'), sortOrder: 2 },
  { ...account('wallet', 'Amazon Pay Wallet', 'wallet'), sortOrder: 3 },
  { ...account('cash', 'Cash', 'cash'), sortOrder: 4 },
];

function setup() {
  const user = userEvent.setup();
  const utils = renderWithAuth([{ path: '/', element: <EntryForm /> }], {
    data: {
      accounts: ACCOUNTS,
      tags: [...DEFAULT_TAGS],
      settings: { ...renderDefaults(), lastUsedAccountId: 'card' },
    },
  });
  return { user, ...utils };
}

function renderDefaults() {
  // Imported lazily so the memory backend's own defaults stay the source.
  return {
    id: 'app' as const,
    currency: 'INR' as const,
    numberFormat: 'en-IN' as const,
    monthlyBudgetPaise: null,
    weekStartsOn: 0 as const,
    paymentApps: ['Google Pay', 'PhonePe', 'Debit card', 'Net banking'],
    lastUsedAccountId: null,
    lastBackupAt: null,
    shortcutsEnabled: true,
    onboarded: true,
  };
}

describe('transferNote', () => {
  const [sbi, federal, card, wallet, cash] = ACCOUNTS;
  it('explains how each kind of transfer counts', () => {
    expect(transferNote(sbi, federal)).toMatch(/^Counts as saved/);
    expect(transferNote(sbi, card)).toMatch(/^Bill payment/);
    expect(transferNote(sbi, wallet)).toMatch(/^Wallet top-up/);
    expect(transferNote(sbi, cash)).toMatch(/^Moving money between your accounts/);
    expect(transferNote(sbi, sbi)).toBe('Pick two different accounts.');
  });
});

describe('EntryForm', () => {
  it('needs an amount above zero with at most two decimals', async () => {
    const { user, backend } = setup();
    const save = await screen.findByRole('button', { name: 'Save expense' });

    await user.click(save);
    expect(screen.getByText('Enter an amount.')).toBeInTheDocument();
    expect(screen.getByLabelText('Amount')).toHaveFocus();

    await user.type(screen.getByLabelText('Amount'), '0');
    await user.click(save);
    expect(screen.getByText('The amount must be above zero.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Amount'));
    await user.type(screen.getByLabelText('Amount'), '12.345');
    await user.click(save);
    expect(screen.getByText('Use at most two decimals.')).toBeInTheDocument();
    expect(backend?.snapshot.entries).toHaveLength(0);
  });

  it('defaults to the last account used and saves an expense with Unknown when no tag is picked', async () => {
    const { user, backend } = setup();
    // The account is one tap away, under More details, with a summary on the button.
    const details = await screen.findByRole('button', { name: /More details/ });
    expect(details).toHaveTextContent('From Credit card');
    expect(details).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('group', { name: 'Paid from' })).not.toBeInTheDocument();
    await user.click(details);
    const paidFrom = screen.getByRole('group', { name: 'Paid from' });
    expect(within(paidFrom).getByRole('button', { name: 'Credit card' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.type(screen.getByLabelText('Amount'), '340');
    await user.type(screen.getByLabelText('What was it for?'), 'Swiggy');
    await user.click(screen.getByRole('button', { name: 'Save expense' }));

    const [entry] = backend?.snapshot.entries ?? [];
    expect(entry).toMatchObject({
      kind: 'spent',
      amountPaise: 34000,
      title: 'Swiggy',
      accountId: 'card',
      tagIds: ['unknown'],
    });
  });

  it('picks several tags with the first as the main tag, and shows Via only for banks', async () => {
    const { user, backend } = setup();
    await screen.findByRole('group', { name: 'Tags' });
    expect(screen.queryByRole('group', { name: 'Via (optional)' })).not.toBeInTheDocument();

    const tags = screen.getByRole('group', { name: 'Tags' });
    await user.click(within(tags).getByRole('button', { name: 'Travel' }));
    await user.click(within(tags).getByRole('button', { name: 'Food' }));
    expect(within(tags).getByRole('button', { name: 'Travel' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: /More details/ }));
    await user.click(
      within(screen.getByRole('group', { name: 'Paid from' })).getByRole('button', { name: 'SBI' }),
    );
    const via = screen.getByRole('group', { name: 'Via (optional)' });
    await user.click(within(via).getByRole('button', { name: 'Google Pay' }));

    await user.type(screen.getByLabelText('Amount'), '60');
    await user.click(screen.getByRole('button', { name: 'Save expense' }));
    expect(backend?.snapshot.entries[0]).toMatchObject({
      accountId: 'sbi',
      via: 'Google Pay',
      tagIds: ['travel', 'food'],
    });
  });

  it('refuses a transfer to the same account and explains the kind of transfer', async () => {
    const { user, backend } = setup();
    await user.click(await screen.findByRole('button', { name: 'Transfer' }));
    // Defaults: SBI to the savings account.
    expect(screen.getByText(/^Counts as saved/)).toBeInTheDocument();

    const to = screen.getByRole('group', { name: 'To' });
    await user.click(within(to).getByRole('button', { name: 'Credit card' }));
    expect(screen.getByText(/^Bill payment/)).toBeInTheDocument();

    await user.click(within(to).getByRole('button', { name: 'SBI' }));
    await user.type(screen.getByLabelText('Amount'), '8400');
    await user.click(screen.getByRole('button', { name: 'Save transfer' }));
    expect(screen.getAllByText('Pick two different accounts.').length).toBeGreaterThan(0);
    expect(backend?.snapshot.entries).toHaveLength(0);

    await user.click(within(to).getByRole('button', { name: 'Credit card' }));
    await user.click(screen.getByRole('button', { name: 'Save transfer' }));
    expect(backend?.snapshot.entries[0]).toMatchObject({
      kind: 'transfer',
      fromAccountId: 'sbi',
      toAccountId: 'card',
      amountPaise: 840000,
    });
  });

  it('Save and add another keeps the type, account and tags and clears the amount and title', async () => {
    const { user, backend } = setup();
    await user.click(await screen.findByRole('button', { name: 'Food' }));
    await user.type(screen.getByLabelText('Amount'), '40');
    await user.type(screen.getByLabelText('What was it for?'), 'Chai');
    await user.click(screen.getByRole('button', { name: 'Save and add another' }));

    expect(await screen.findByText('Saved “Chai”. Ready for the next one.')).toBeInTheDocument();
    expect(screen.getByLabelText('Amount')).toHaveValue('');
    expect(screen.getByLabelText('What was it for?')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Food' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Amount')).toHaveFocus();
    expect(backend?.snapshot.entries).toHaveLength(1);
  });

  it('adds an account inline and selects it straight away', async () => {
    const { user, backend } = setup();
    await user.click(await screen.findByRole('button', { name: /More details/ }));
    await user.click(screen.getByRole('button', { name: 'Account' }));
    await user.type(screen.getByLabelText('New account name'), 'HDFC');
    await user.click(screen.getByRole('button', { name: 'Add and use this account' }));

    const paidFrom = screen.getByRole('group', { name: 'Paid from' });
    expect(within(paidFrom).getByRole('button', { name: 'HDFC' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(backend?.snapshot.accounts.map((a) => a.name)).toContain('HDFC');
  });

  it('saves a monthly repeat rule with the entry', async () => {
    const { user, backend } = setup();
    await user.type(await screen.findByLabelText('Amount'), '199');
    await user.type(screen.getByLabelText('What was it for?'), 'Netflix');
    await user.click(
      within(screen.getByRole('group', { name: 'Repeat' })).getByRole('button', {
        name: 'Monthly',
      }),
    );
    expect(
      screen.getByText(/^Adds itself on the \d+(st|nd|rd|th) of every month/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save expense' }));

    const [rule] = backend?.snapshot.repeatRules ?? [];
    expect(rule).toMatchObject({
      frequency: 'monthly',
      template: { title: 'Netflix', amountPaise: 19900 },
    });
    expect(backend?.snapshot.entries[0]).toMatchObject({ repeatRuleId: rule?.id });
  });
});
