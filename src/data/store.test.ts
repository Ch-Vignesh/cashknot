import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, DEFAULT_TAGS } from '../db/defaults';
import {
  SAMPLE_ACCOUNTS,
  SAMPLE_ENTRIES,
  SAMPLE_REPEAT_RULES,
  SAMPLE_TAGS,
  sampleSettings,
} from '../domain/sample';
import type { Account, Entry, SpentEntry } from '../domain/types';
import type { Backend } from './backend';
import { createMemoryBackend } from './memoryBackend';
import { DataStore } from './store';

const card: Account = {
  id: 'card',
  name: 'Credit card',
  type: 'credit',
  isSavings: false,
  color: '#3D2BE8',
  archived: false,
  sortOrder: 0,
};
const sbi: Account = { ...card, id: 'sbi', name: 'SBI', type: 'bank', sortOrder: 1 };

const spent = (overrides: Partial<SpentEntry> = {}): SpentEntry => ({
  id: crypto.randomUUID(),
  kind: 'spent',
  amountPaise: 34000,
  title: 'Swiggy',
  date: '2026-11-11',
  accountId: 'card',
  via: null,
  tagIds: ['food'],
  repeatRuleId: null,
  periodKey: null,
  createdAt: '2026-11-11T10:00:00.000Z',
  updatedAt: '2026-11-11T10:00:00.000Z',
  deletedAt: null,
  ...overrides,
});

async function freshStore(initial: Parameters<typeof createMemoryBackend>[0] = {}) {
  const backend = createMemoryBackend({ accounts: [card, sbi], ...initial });
  const store = new DataStore(backend);
  await store.load();
  return { store, backend };
}

describe('DataStore', () => {
  it('loads the backend and starts ready', async () => {
    const { store } = await freshStore();
    expect(store.getState().status).toBe('ready');
    expect(store.getState().data.tags).toHaveLength(9);
  });

  it('reports a backend that fails to load', async () => {
    const backend = {
      ...createMemoryBackend(),
      load: () => Promise.reject(new Error('disk full')),
    };
    const store = new DataStore(backend);
    await store.load();
    expect(store.getState()).toMatchObject({ status: 'error', error: 'disk full' });
  });

  it('saves a new entry, remembers the account, and persists both', async () => {
    const { store, backend } = await freshStore();
    await store.saveEntry(spent({ accountId: 'sbi' }));
    expect(backend.snapshot.entries).toHaveLength(1);
    expect(store.getState().data.settings.lastUsedAccountId).toBe('sbi');
    expect(backend.snapshot.settings.lastUsedAccountId).toBe('sbi');
  });

  it('edits in place, keeping the id and created time', async () => {
    const { store, backend } = await freshStore();
    const saved = await store.saveEntry(spent());
    await store.saveEntry({ ...saved, amountPaise: 50000 });
    expect(backend.snapshot.entries).toHaveLength(1);
    expect(backend.snapshot.entries[0]).toMatchObject({
      id: saved.id,
      amountPaise: 50000,
      createdAt: saved.createdAt,
    });
  });

  it('soft-deletes and restores', async () => {
    const { store, backend } = await freshStore();
    const saved = await store.saveEntry(spent());
    await store.deleteEntry(saved.id);
    expect(backend.snapshot.entries[0]?.deletedAt).not.toBeNull();
    await store.restoreEntry(saved.id);
    expect(backend.snapshot.entries[0]?.deletedAt).toBeNull();
  });

  it('creates a repeat rule with a new entry, and links them', async () => {
    const { store, backend } = await freshStore();
    const saved = await store.saveEntry(
      spent({ title: 'Netflix', amountPaise: 19900, date: '2026-11-14' }),
      {
        repeat: 'monthly',
      },
    );
    const [rule] = backend.snapshot.repeatRules;
    expect(rule).toMatchObject({
      frequency: 'monthly',
      dayOfMonth: 14,
      startDate: '2026-11-14',
      paused: false,
    });
    expect(saved).toMatchObject({ repeatRuleId: rule?.id, periodKey: '2026-11' });
  });

  it('"This and future ones" updates the rule; "Only this one" leaves it', async () => {
    const { store, backend } = await freshStore();
    const saved = await store.saveEntry(spent({ amountPaise: 19900 }), { repeat: 'monthly' });
    await store.saveEntry({ ...saved, amountPaise: 22900 });
    expect(backend.snapshot.repeatRules[0]?.template.amountPaise).toBe(19900);
    await store.saveEntry({ ...saved, amountPaise: 24900 }, { applyToRule: true });
    expect(backend.snapshot.repeatRules[0]?.template.amountPaise).toBe(24900);
  });

  it('runs repeats once: a second run adds nothing', async () => {
    const { store } = await freshStore({
      accounts: [...SAMPLE_ACCOUNTS],
      tags: [...SAMPLE_TAGS],
      entries: [...SAMPLE_ENTRIES],
      repeatRules: [...SAMPLE_REPEAT_RULES],
      settings: sampleSettings(),
    });
    // From the sample's 11 Nov to 28 Nov: Netflix (14th) and Amazon Prime (22nd).
    expect(await store.runRepeats('2026-11-28')).toBe(2);
    expect(await store.runRepeats('2026-11-28')).toBe(0);
    // A deleted occurrence never comes back.
    const netflix = store
      .getState()
      .data.entries.find((e) => e.title === 'Netflix' && e.periodKey === '2026-11');
    await store.deleteEntry(netflix!.id);
    expect(await store.runRepeats('2026-11-30')).toBe(0);
  });

  it('rolls back a change the backend refuses', async () => {
    const memory = createMemoryBackend({ accounts: [card] });
    const failing: Backend = { ...memory, putEntries: () => Promise.reject(new Error('offline')) };
    const store = new DataStore(failing);
    await store.load();
    await expect(store.saveEntry(spent())).rejects.toThrow('offline');
    expect(store.getState().data.entries).toHaveLength(0);
  });

  it('adds accounts and tags with the next free palette color', async () => {
    const { store } = await freshStore();
    const hdfc = await store.addAccount({ name: '  HDFC ', type: 'bank', isSavings: true });
    expect(hdfc).toMatchObject({ name: 'HDFC', isSavings: true, sortOrder: 2 });
    const wallet = await store.addAccount({ name: 'Paytm', type: 'wallet', isSavings: true });
    expect(wallet.isSavings).toBe(false); // only bank accounts can be savings
    expect(hdfc.color).not.toBe(wallet.color);
    const gifts = await store.addTag('Gifts');
    expect(store.getState().data.tags.map((t) => t.color)).not.toContain(undefined);
    expect(DEFAULT_TAGS.map((t) => t.color)).not.toContain(gifts.color);
  });

  it('deletes only unused accounts and tags, and never Unknown', async () => {
    const { store } = await freshStore();
    await store.saveEntry(spent({ accountId: 'card', tagIds: ['food'] }));
    expect(store.isAccountUsed('card')).toBe(true);
    await expect(store.deleteAccount('card')).rejects.toThrow(/archive/);
    await store.deleteAccount('sbi');
    expect(store.getState().data.accounts.map((a) => a.id)).toEqual(['card']);

    await expect(store.deleteTag('food')).rejects.toThrow(/archive/);
    await expect(store.deleteTag('unknown')).rejects.toThrow(/Unknown/);
    await store.deleteTag('fun');
    expect(store.getState().data.tags.map((t) => t.id)).not.toContain('fun');
  });

  it('counts deleted entries and repeat rules as uses', async () => {
    const { store } = await freshStore();
    const saved = await store.saveEntry(spent({ accountId: 'sbi', tagIds: ['travel'] }));
    await store.deleteEntry(saved.id);
    expect(store.isAccountUsed('sbi')).toBe(true);
    expect(store.isTagUsed('travel')).toBe(true);
  });

  it('keeps Unknown from being archived', async () => {
    const { store } = await freshStore();
    const unknown = store.getState().data.tags.find((t) => t.isSystem)!;
    await store.saveTag({ ...unknown, archived: true });
    expect(store.getState().data.tags.find((t) => t.isSystem)?.archived).toBe(false);
  });

  it('imports by replacing or merging by id', async () => {
    const { store, backend } = await freshStore();
    const mine = await store.saveEntry(spent({ title: 'Mine' }));
    const theirs: Entry = spent({ title: 'From backup' });
    const incoming = {
      accounts: [card],
      tags: [...DEFAULT_TAGS],
      entries: [theirs, { ...mine, title: 'Mine, edited in backup' }],
      repeatRules: [],
      settings: DEFAULT_SETTINGS,
    };
    await store.importSnapshot(incoming, 'merge');
    expect(backend.snapshot.entries.map((e) => e.title).sort()).toEqual([
      'From backup',
      'Mine, edited in backup',
    ]);
    expect(backend.snapshot.accounts.map((a) => a.id)).toEqual(['card', 'sbi']);

    await store.importSnapshot({ ...incoming, entries: [theirs] }, 'replace');
    expect(backend.snapshot.entries.map((e) => e.title)).toEqual(['From backup']);
    expect(backend.snapshot.accounts.map((a) => a.id)).toEqual(['card']);
  });

  it('deletes everything back to the default tags', async () => {
    const { store, backend } = await freshStore();
    await store.saveEntry(spent());
    await store.deleteAll();
    expect(backend.snapshot).toMatchObject({ entries: [], accounts: [], repeatRules: [] });
    expect(backend.snapshot.tags).toHaveLength(9);
    expect(backend.snapshot.settings.onboarded).toBe(true);
  });
});
