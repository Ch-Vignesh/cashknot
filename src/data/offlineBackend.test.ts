import { beforeEach, describe, expect, it } from 'vitest';
import type { Entry } from '../domain/types';
import { createFakeSupabase, type FakeSupabase } from '../test/fakeSupabase';
import { fakeSupabaseClient } from '../test/fakeSupabaseClient';
import {
  createMemoryOfflineStorage,
  withOfflineSupport,
  type SyncingBackend,
} from './offlineBackend';
import { sampleSnapshot } from './sampleSnapshot';
import { DataStore } from './store';
import { createSupabaseBackend } from './supabaseBackend';

const USER = '00000000-0000-4000-8000-000000000001';
const now = '2026-12-01T10:00:00.000Z';

let fake: FakeSupabase;
let storage: ReturnType<typeof createMemoryOfflineStorage>;

beforeEach(() => {
  fake = createFakeSupabase();
  fake.addUser(USER);
  storage = createMemoryOfflineStorage();
});

function makeBackend(): SyncingBackend {
  return withOfflineSupport(createSupabaseBackend(fakeSupabaseClient(fake).client, USER), storage, {
    rememberDelayMs: 0,
  });
}

async function readyStore(backend = makeBackend()) {
  const store = new DataStore(backend);
  await store.load();
  expect(store.getState().status).toBe('ready');
  return { store, backend };
}

const spend = (accountId: string, tagId: string, amountPaise: number): Entry => ({
  id: crypto.randomUUID(),
  kind: 'spent',
  amountPaise,
  title: 'Curd',
  date: '2026-12-01',
  accountId,
  via: null,
  tagIds: [tagId],
  repeatRuleId: null,
  periodKey: null,
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('offline support', () => {
  it('online: saves go straight through, and the device keeps a copy', async () => {
    const { store, backend } = await readyStore();
    await store.addAccount({ name: 'Bank', type: 'bank' });
    expect(fake.rows('accounts')).toHaveLength(1);
    expect(backend.syncStatus()).toEqual({ pending: 0, offline: false, syncing: false });
    await tick();
    expect(storage.snapshot?.accounts.map((a) => a.name)).toEqual(['Bank']);
  });

  it('offline: a save stays on screen and waits; back online, it syncs in order', async () => {
    const { store, backend } = await readyStore();
    fake.offline = true;

    // A new account, then an entry that uses it: the order matters to the database.
    const bank = await store.addAccount({ name: 'Bank', type: 'bank' });
    const unknown = store.getState().data.tags.find((t) => t.isSystem)!;
    await store.saveEntry(spend(bank.id, unknown.id, 6000));

    expect(store.getState().data.entries).toHaveLength(1);
    expect(backend.syncStatus()).toMatchObject({ pending: 3, offline: true });
    expect(fake.rows('entries')).toEqual([]);

    fake.offline = false;
    await backend.sync();
    expect(backend.syncStatus()).toEqual({ pending: 0, offline: false, syncing: false });
    expect(fake.rows('accounts')).toHaveLength(1);
    expect(fake.rows('entries')).toEqual([expect.objectContaining({ amount_paise: 6000 })]);
  });

  it('while changes wait, new ones queue behind them even if the network is back', async () => {
    const { store, backend } = await readyStore();
    fake.offline = true;
    const bank = await store.addAccount({ name: 'Bank', type: 'bank' });
    fake.offline = false;
    const unknown = store.getState().data.tags.find((t) => t.isSystem)!;
    await store.saveEntry(spend(bank.id, unknown.id, 6000));
    // Queued behind the account, then sent together.
    await backend.sync();
    expect(fake.rows('entries')).toHaveLength(1);
    expect(backend.syncStatus().pending).toBe(0);
  });

  it('opens offline from the device copy, with waiting changes on top', async () => {
    const first = await readyStore();
    const bank = await first.store.addAccount({ name: 'Bank', type: 'bank' });
    await tick();
    fake.offline = true;
    const unknown = first.store.getState().data.tags.find((t) => t.isSystem)!;
    await first.store.saveEntry(spend(bank.id, unknown.id, 6000));

    // A reload while still offline.
    const { store, backend } = await readyStore(makeBackend());
    expect(store.getState().data.accounts.map((a) => a.name)).toEqual(['Bank']);
    expect(store.getState().data.entries).toHaveLength(1);
    // The entry, and the "last used account" setting it changed.
    expect(backend.syncStatus()).toMatchObject({ pending: 2, offline: true });
  });

  it('without a device copy, opening offline still says it’s offline', async () => {
    fake.offline = true;
    const store = new DataStore(makeBackend());
    await store.load();
    expect(store.getState()).toMatchObject({
      status: 'error',
      error: expect.stringMatching(/offline/),
    });
  });

  it('replacing everything needs the internet and changes nothing offline', async () => {
    const { store } = await readyStore();
    fake.offline = true;
    await expect(store.importSnapshot(sampleSnapshot(), 'replace')).rejects.toThrow(/offline/);
    expect(store.getState().data.entries).toEqual([]);
    fake.offline = false;
    await store.importSnapshot(sampleSnapshot(), 'replace');
    expect(fake.rows('entries').length).toBeGreaterThan(0);
  });

  it('a queued change the server refuses for good is dropped and reported', async () => {
    const { store, backend } = await readyStore();
    const dropped: string[] = [];
    backend.onDropped((e) => dropped.push(e.message));
    fake.offline = true;
    // Points at an account the server doesn't have: it can never be saved.
    const unknown = store.getState().data.tags.find((t) => t.isSystem)!;
    await store.saveEntry(spend(crypto.randomUUID(), unknown.id, 100));
    fake.offline = false;
    await backend.sync();
    expect(dropped).toEqual([expect.stringMatching(/account or repeat that no longer exists/)]);
    expect(backend.syncStatus().pending).toBe(0);
  });
});
