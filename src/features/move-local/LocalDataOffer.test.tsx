import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { Snapshot } from '../../data/backend';
import { createSupabaseBackend } from '../../data/supabaseBackend';
import { DEFAULT_SETTINGS, DEFAULT_TAGS } from '../../db/defaults';
import { fakeAuth, renderWithAuth } from '../../test/auth';
import { createFakeSupabase, type FakeSupabase } from '../../test/fakeSupabase';
import { fakeSupabaseClient } from '../../test/fakeSupabaseClient';
import { LocalDataOffer } from './LocalDataOffer';
import type { LocalDataSource } from './localDataSource';

const USER = '00000000-0000-4000-8000-000000000001';
const now = '2026-10-03T10:00:00.000Z';

function browserData(): Snapshot {
  const cash = crypto.randomUUID();
  return {
    accounts: [
      {
        id: cash,
        name: 'Cash',
        type: 'cash',
        isSavings: false,
        color: '#2BC48A',
        archived: false,
        sortOrder: 0,
      },
    ],
    tags: [...DEFAULT_TAGS],
    repeatRules: [],
    entries: [
      {
        id: crypto.randomUUID(),
        kind: 'spent',
        amountPaise: 6000,
        title: 'Curd',
        date: '2026-10-03',
        accountId: cash,
        via: null,
        tagIds: ['groceries'],
        repeatRuleId: null,
        periodKey: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    ],
    settings: { ...DEFAULT_SETTINGS, onboarded: true },
  };
}

let fake: FakeSupabase;
let source: { load: Mock<LocalDataSource['load']>; clear: Mock<LocalDataSource['clear']> };

beforeEach(() => {
  fake = createFakeSupabase();
  fake.addUser(USER);
  source = {
    load: vi.fn().mockResolvedValue(browserData()),
    clear: vi.fn().mockResolvedValue(undefined),
  };
});

function renderOffer(place: 'home' | 'backup' = 'home') {
  const auth = fakeAuth();
  return renderWithAuth(
    [{ path: '/', element: <LocalDataOffer place={place} source={source} /> }],
    {
      auth: { ...auth, user: { ...auth.user!, id: USER } },
      backend: createSupabaseBackend(fakeSupabaseClient(fake).client, USER),
    },
  );
}

describe('Move this browser’s data into the account', () => {
  it('offers what the browser has, then moves it into the account and clears the browser', async () => {
    const user = userEvent.setup();
    renderOffer();
    expect(
      await screen.findByText(/1 entry and 1 account are saved only in this browser/),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Move into my account' }));
    expect(await screen.findByText('Moved 1 entry and 1 account into your account.')).toBeVisible();
    expect(source.clear).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Move into my account' })).not.toBeInTheDocument();

    const groceries = fake.rows('tags').find((t) => t.name === 'Groceries')!.id;
    expect(fake.rows('entries')).toEqual([
      expect.objectContaining({ amount_paise: 6000, tag_ids: [groceries] }),
    ]);
    expect(fake.rows('accounts')).toEqual([expect.objectContaining({ name: 'Cash' })]);
  });

  it('Not now hides it on Home and remembers, but Backup and data still offers it', async () => {
    const user = userEvent.setup();
    const { unmount } = renderOffer('home');
    await user.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(screen.queryByText(/saved only in this browser/)).not.toBeInTheDocument();
    unmount();

    renderOffer('home');
    await vi.waitFor(() => expect(source.load).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/saved only in this browser/)).not.toBeInTheDocument();

    renderOffer('backup');
    expect(await screen.findByText(/saved only in this browser/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Not now' })).not.toBeInTheDocument();
  });

  it('stays hidden when the browser has nothing to move', async () => {
    source.load.mockResolvedValue({ ...browserData(), accounts: [], entries: [] });
    renderOffer();
    await vi.waitFor(() => expect(source.load).toHaveBeenCalled());
    expect(screen.queryByText(/saved only in this browser/)).not.toBeInTheDocument();
  });
});
