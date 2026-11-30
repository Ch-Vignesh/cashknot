import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, DEFAULT_TAGS } from '../db/defaults';
import { SAMPLE_ENTRIES } from '../domain/sample';
import type { Entry, RepeatRule } from '../domain/types';
import { createFakeSupabase, type FakeSupabase } from '../test/fakeSupabase';
import { fakeSupabaseClient } from '../test/fakeSupabaseClient';
import type { Backend, Snapshot } from './backend';
import { isUuid } from './remapIds';
import { sampleSnapshot } from './sampleSnapshot';
import { DataStore } from './store';
import { createSupabaseBackend } from './supabaseBackend';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';

let fake: FakeSupabase;
let backend: Backend;

beforeEach(() => {
  fake = createFakeSupabase();
  fake.addUser(USER);
  fake.addUser(OTHER);
  backend = createSupabaseBackend(fakeSupabaseClient(fake).client, USER);
});

async function readyStore(b: Backend = backend) {
  const store = new DataStore(b);
  await store.load();
  expect(store.getState().status).toBe('ready');
  return store;
}

const id = () => crypto.randomUUID();
const now = '2026-11-30T10:00:00.000Z';

describe('Supabase backend', () => {
  it('loads a new account: the default tags and settings, nobody else’s', async () => {
    const data = await backend.load();
    expect(data.tags.map((t) => t.name)).toEqual(DEFAULT_TAGS.map((t) => t.name));
    expect(data.tags.filter((t) => t.isSystem).map((t) => t.name)).toEqual(['Unknown']);
    expect(data.settings).toMatchObject({ id: 'app', onboarded: false, monthlyBudgetPaise: null });
    expect(data.accounts).toEqual([]);
    expect(data.entries).toEqual([]);
  });

  it('saves and reads back every kind of entry, repeat rule and setting', async () => {
    const bank = {
      id: id(),
      name: 'SBI',
      type: 'bank' as const,
      isSavings: false,
      color: '#3DB2FF',
      archived: false,
      sortOrder: 0,
    };
    const savings = { ...bank, id: id(), name: 'CUB', isSavings: true, sortOrder: 1 };
    await backend.putAccount(bank);
    await backend.putAccount(savings);
    const { tags } = await backend.load();
    const food = tags.find((t) => t.name === 'Food')!;

    const rule: RepeatRule = {
      id: id(),
      template: {
        kind: 'spent',
        amountPaise: 19900,
        title: 'Netflix',
        accountId: bank.id,
        via: null,
        tagIds: [food.id],
      },
      frequency: 'monthly',
      dayOfMonth: 29,
      month: null,
      startDate: '2026-10-29',
      endDate: null,
      paused: false,
    };
    await backend.putRepeatRule(rule);

    const base = {
      title: '',
      repeatRuleId: null,
      periodKey: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    const entries: Entry[] = [
      {
        ...base,
        id: id(),
        kind: 'spent',
        amountPaise: 19500,
        date: '2026-10-01',
        accountId: bank.id,
        via: 'Google Pay',
        tagIds: [food.id],
      },
      {
        ...base,
        id: id(),
        kind: 'received',
        amountPaise: 210,
        date: '2026-10-03',
        accountId: bank.id,
        via: '',
        receivedType: 'cashback',
      },
      {
        ...base,
        id: id(),
        kind: 'transfer',
        amountPaise: 6000000,
        date: '2026-10-07',
        fromAccountId: bank.id,
        toAccountId: savings.id,
      },
      {
        ...base,
        id: id(),
        kind: 'spent',
        amountPaise: 19900,
        date: '2026-10-29',
        accountId: bank.id,
        via: null,
        tagIds: [food.id],
        repeatRuleId: rule.id,
        periodKey: '2026-10',
        deletedAt: now,
      },
    ];
    await backend.putEntries(entries);
    await backend.putSettings({
      ...DEFAULT_SETTINGS,
      monthlyBudgetPaise: 3000000,
      weekStartsOn: 1,
      onboarded: true,
      lastUsedAccountId: bank.id,
    });

    const back = await backend.load();
    expect(back.accounts).toEqual([bank, savings]);
    expect(back.repeatRules).toEqual([rule]);
    const byId = new Map(back.entries.map((e) => [e.id, e]));
    expect(byId.get(entries[0]!.id)).toEqual(entries[0]);
    // An empty "via" is stored as none.
    expect(byId.get(entries[1]!.id)).toEqual({ ...entries[1], via: null });
    expect(byId.get(entries[2]!.id)).toEqual(entries[2]);
    expect(byId.get(entries[3]!.id)).toEqual(entries[3]);
    expect(back.settings).toMatchObject({
      monthlyBudgetPaise: 3000000,
      weekStartsOn: 1,
      onboarded: true,
      lastUsedAccountId: bank.id,
    });

    // Every row carries the owner, and the other user sees none of it.
    expect(fake.rows('entries').every((r) => r.user_id === USER)).toBe(true);
    const other = await createSupabaseBackend(fakeSupabaseClient(fake).client, OTHER).load();
    expect(other.entries).toEqual([]);
    expect(other.accounts).toEqual([]);
  });

  it('reads more than one page of entries', async () => {
    const store = await readyStore();
    const account = await store.addAccount({ name: 'Cash', type: 'cash' });
    const unknown = store.getState().data.tags.find((t) => t.isSystem)!;
    const many: Entry[] = Array.from({ length: 2345 }, (_, i) => ({
      id: id(),
      kind: 'spent',
      amountPaise: 100 + i,
      title: '',
      date: '2026-10-01',
      accountId: account.id,
      via: null,
      tagIds: [unknown.id],
      repeatRuleId: null,
      periodKey: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }));
    await backend.putEntries(many);
    const data = await backend.load();
    expect(data.entries).toHaveLength(2345);
    expect(new Set(data.entries.map((e) => e.id)).size).toBe(2345);
  });

  it('loads the sample month into the account, reusing its own tags', async () => {
    const store = await readyStore();
    const before = store.getState().data.tags;
    await store.importSnapshot(sampleSnapshot(), 'replace');

    const reloaded = await backend.load();
    const live = (s: Snapshot) => s.entries.filter((e) => e.deletedAt === null).length;
    expect(live(reloaded)).toBe(SAMPLE_ENTRIES.filter((e) => e.deletedAt === null).length);
    expect(reloaded.accounts).toHaveLength(8);
    // The account's own Unknown and Food tags are still there, with the same ids.
    const ids = (s: { id: string; name: string }[], name: string) =>
      s.find((t) => t.name === name)?.id;
    expect(ids(reloaded.tags, 'Unknown')).toBe(ids(before, 'Unknown'));
    expect(ids(reloaded.tags, 'Food')).toBe(ids(before, 'Food'));
    expect(reloaded.tags.filter((t) => t.isSystem)).toHaveLength(1);
    // What's on screen matches what's stored.
    expect(live(store.getState().data)).toBe(live(reloaded));
  });

  it('Delete all data keeps the default tags and removes the rest', async () => {
    const store = await readyStore();
    await store.importSnapshot(sampleSnapshot(), 'replace');
    await store.addTag('Health');
    await store.deleteAll();

    const reloaded = await backend.load();
    expect(reloaded.entries).toEqual([]);
    expect(reloaded.accounts).toEqual([]);
    expect(reloaded.repeatRules).toEqual([]);
    expect(reloaded.tags.map((t) => t.name).sort()).toEqual(DEFAULT_TAGS.map((t) => t.name).sort());
    expect(reloaded.tags.every((t) => isUuid(t.id))).toBe(true);
    expect(reloaded.settings.onboarded).toBe(true);
  });

  it('moves this browser’s data in: default tags and same-named accounts match', async () => {
    const store = await readyStore();
    await store.addAccount({ name: 'SBI', type: 'bank' });
    const accountTags = store.getState().data.tags;

    // As kept in IndexedDB before login: tag ids like "food" and "unknown".
    const local: Snapshot = {
      accounts: [
        {
          id: id(),
          name: 'sbi',
          type: 'bank',
          isSavings: false,
          color: '#3DB2FF',
          archived: false,
          sortOrder: 0,
        },
        {
          id: id(),
          name: 'Cash',
          type: 'cash',
          isSavings: false,
          color: '#2BC48A',
          archived: false,
          sortOrder: 1,
        },
      ],
      tags: [...DEFAULT_TAGS],
      repeatRules: [],
      entries: [],
      settings: { ...DEFAULT_SETTINGS, monthlyBudgetPaise: 2500000, onboarded: true },
    };
    const sbi = local.accounts[0]!;
    const cash = local.accounts[1]!;
    const base = {
      title: '',
      via: null,
      repeatRuleId: null,
      periodKey: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    local.entries = [
      {
        ...base,
        id: id(),
        kind: 'spent',
        amountPaise: 6000,
        date: '2026-10-03',
        accountId: sbi.id,
        tagIds: ['groceries'],
      },
      {
        ...base,
        id: 'not-a-uuid',
        kind: 'spent',
        amountPaise: 7000,
        date: '2026-10-03',
        accountId: cash.id,
        tagIds: ['unknown'],
      },
    ];

    await store.moveIn(local);
    const data = await backend.load();
    expect(data.accounts.map((a) => a.name).sort()).toEqual(['Cash', 'SBI']);
    const sbiId = data.accounts.find((a) => a.name.toLowerCase() === 'sbi')!.id;
    const groceries = accountTags.find((t) => t.name === 'Groceries')!.id;
    const unknown = accountTags.find((t) => t.isSystem)!.id;
    expect(data.entries.find((e) => e.amountPaise === 6000)).toMatchObject({
      accountId: sbiId,
      tagIds: [groceries],
    });
    expect(data.entries.find((e) => e.amountPaise === 7000)).toMatchObject({ tagIds: [unknown] });
    expect(data.entries.every((e) => isUuid(e.id))).toBe(true);
    expect(data.tags).toHaveLength(DEFAULT_TAGS.length);
    // A brand-new account takes the browser's settings.
    expect(data.settings).toMatchObject({ monthlyBudgetPaise: 2500000, onboarded: true });
  });

  it('import refuses entries that point at a missing account, changing nothing', async () => {
    const store = await readyStore();
    await store.importSnapshot(sampleSnapshot(), 'replace');
    const before = fake.rows('entries').length;
    const broken = sampleSnapshot();
    broken.accounts = broken.accounts.slice(1);
    await expect(store.importSnapshot(broken, 'replace')).rejects.toThrow(/nothing was changed/);
    expect(fake.rows('entries')).toHaveLength(before);
  });

  it('offline: the change is undone on screen and the message says why', async () => {
    const store = await readyStore();
    const errors: string[] = [];
    store.onWriteError((e) => errors.push(e.message));
    fake.offline = true;
    await expect(store.addAccount({ name: 'SBI', type: 'bank' })).rejects.toThrow(/offline/);
    expect(store.getState().data.accounts).toEqual([]);
    expect(errors).toEqual([expect.stringMatching(/^You're offline/)]);

    const reload = new DataStore(backend);
    await reload.load();
    expect(reload.getState()).toMatchObject({
      status: 'error',
      error: expect.stringMatching(/offline/),
    });
    fake.offline = false;
    await reload.load();
    expect(reload.getState().status).toBe('ready');
  });
});
