import { beforeEach, describe, expect, it } from 'vitest';
import { sampleSnapshot } from '../data/sampleSnapshot';
import type { SpentEntry } from '../domain/types';
import { createFakeSupabase, type FakeSupabase } from '../test/fakeSupabase';
import { createApi, type Http, type Session } from './api';
import { loadForWidget, readOutbox, saveEntry, type KeyValue, type SessionStore } from './device';
import { widgetView } from './summary';

const USER = '00000000-0000-4000-8000-000000000001';

describe('widget numbers', () => {
  it('match the website’s for the sample month', () => {
    const view = widgetView(sampleSnapshot(), '2026-11-11');
    expect(view.monthName).toBe('November');
    expect(view.actuallySpent).toBe('₹10,559');
    expect(view.budget).toMatchObject({
      usedPercent: 35,
      total: '₹30,000',
      left: '₹19,441',
      perDay: '₹1,023',
    });
    expect(view.comparison).toBe('₹1,751 less than October');
    expect(view.ribbon.map((s) => s.name)).toEqual([
      'Shopping',
      'Groceries',
      'Bills',
      'Food',
      'Travel',
      'Other',
    ]);
    expect(view.topTags).toHaveLength(5);
    expect(view.footer).toBe('35% of budget · day 11');
  });
});

/** The fake database for data, plus a stand-in for Supabase's sign-in endpoint. */
function fakeHttp(fake: FakeSupabase): Http {
  return {
    async request(method, url, _headers, body) {
      if (fake.offline) throw new TypeError('The Internet connection appears to be offline.');
      if (url.includes('/auth/v1/token')) {
        const grant = new URL(url).searchParams.get('grant_type');
        const payload = JSON.parse(body ?? '{}') as { password?: string; refresh_token?: string };
        const refused =
          (grant === 'password' && payload.password !== 'Rupee2026') ||
          (grant === 'refresh_token' && payload.refresh_token === 'revoked');
        if (refused) return { status: 400, text: '{"error_code":"invalid_credentials"}' };
        return {
          status: 200,
          text: JSON.stringify({
            access_token: 'access',
            refresh_token: 'refresh-2',
            expires_in: 3600,
            user: { id: USER, email: 'me@example.com' },
          }),
        };
      }
      const res = fake.handle({ method, url, body: body ?? null });
      return { status: res.status, text: res.body };
    },
  };
}

function memoryKv(): KeyValue & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get: (k) => map.get(k) ?? null,
    set: (k, v) => {
      map.set(k, v);
    },
    remove: (k) => {
      map.delete(k);
    },
  };
}

function memorySessions(initial: Session | null = null): SessionStore & { value: Session | null } {
  const store = {
    value: initial,
    get: () => store.value,
    set: (s: Session) => {
      store.value = s;
    },
    clear: () => {
      store.value = null;
    },
  };
  return store;
}

let fake: FakeSupabase;
let api: ReturnType<typeof createApi>;
let accountId: string;
let tagId: string;

beforeEach(() => {
  fake = createFakeSupabase();
  fake.addUser(USER);
  accountId = crypto.randomUUID();
  fake.handle({
    method: 'POST',
    url: '/rest/v1/accounts?on_conflict=id',
    body: JSON.stringify([
      {
        id: accountId,
        user_id: USER,
        name: 'Bank',
        type: 'bank',
        is_savings: false,
        color: '#3DB2FF',
        archived: false,
        sort_order: 0,
      },
    ]),
  });
  tagId = String(fake.rows('tags').find((t) => t.name === 'Groceries')!.id);
  api = createApi(fakeHttp(fake), 'https://example.supabase.co', 'publishable');
});

const entry = (amountPaise: number, title = 'Curd'): SpentEntry => ({
  id: crypto.randomUUID(),
  kind: 'spent',
  amountPaise,
  title,
  date: '2026-12-01',
  accountId,
  via: null,
  tagIds: [tagId],
  repeatRuleId: null,
  periodKey: null,
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T09:00:00.000Z',
  deletedAt: null,
});

describe('widget data', () => {
  it('signs in, loads the account, and keeps a copy', async () => {
    await expect(api.signIn('me@example.com', 'wrong')).rejects.toMatchObject({
      code: 'credentials',
    });
    const sessions = memorySessions(await api.signIn(' Me@Example.com ', 'Rupee2026'));
    const kv = memoryKv();
    const loaded = await loadForWidget(api, kv, sessions, '2026-11-01');
    expect(loaded.state).toBe('ok');
    expect(loaded.data?.tags).toHaveLength(9);
    expect(loaded.data?.accounts.map((a) => a.name)).toEqual(['Bank']);
    expect(kv.map.has('cache.json')).toBe(true);
  });

  it('offline: the entry waits on the phone, shows in the numbers, and syncs later', async () => {
    const sessions = memorySessions(await api.signIn('me@example.com', 'Rupee2026'));
    const kv = memoryKv();
    await loadForWidget(api, kv, sessions, '2026-11-01');

    fake.offline = true;
    expect(await saveEntry(api, kv, sessions, entry(6000))).toEqual({ synced: false });
    const offline = await loadForWidget(api, kv, sessions, '2026-11-01');
    expect(offline).toMatchObject({ state: 'offline', pending: 1 });
    expect(offline.data?.entries.map((e) => e.amountPaise)).toEqual([6000]);
    expect(fake.rows('entries')).toEqual([]);

    fake.offline = false;
    const back = await loadForWidget(api, kv, sessions, '2026-11-01');
    expect(back).toMatchObject({ state: 'ok', pending: 0 });
    expect(fake.rows('entries')).toEqual([
      expect.objectContaining({ amount_paise: 6000, title: 'Curd' }),
    ]);
  });

  it('online: a saved entry goes straight to the account', async () => {
    const sessions = memorySessions(await api.signIn('me@example.com', 'Rupee2026'));
    const kv = memoryKv();
    expect(await saveEntry(api, kv, sessions, entry(250, 'Eggs'))).toEqual({ synced: true });
    expect(readOutbox(kv)).toEqual([]);
    expect(fake.rows('entries')).toHaveLength(1);
  });

  it('an expired session renews itself; a revoked one asks to sign in again', async () => {
    const old: Session = {
      accessToken: 'old',
      refreshToken: 'r1',
      expiresAt: 0,
      userId: USER,
      email: 'me@example.com',
    };
    const sessions = memorySessions(old);
    const kv = memoryKv();
    expect((await loadForWidget(api, kv, sessions, '2026-11-01')).state).toBe('ok');
    expect(sessions.value?.refreshToken).toBe('refresh-2');

    sessions.set({ ...old, refreshToken: 'revoked' });
    expect((await loadForWidget(api, kv, sessions, '2026-11-01')).state).toBe('signed-out');
    expect(sessions.value).toBeNull();
  });

  it('drops an entry the server refuses for good, and keeps the rest', async () => {
    const sessions = memorySessions(await api.signIn('me@example.com', 'Rupee2026'));
    const kv = memoryKv();
    fake.offline = true;
    await saveEntry(api, kv, sessions, { ...entry(100, 'Broken'), accountId: crypto.randomUUID() });
    await saveEntry(api, kv, sessions, entry(200, 'Fine'));
    fake.offline = false;
    const loaded = await loadForWidget(api, kv, sessions, '2026-11-01');
    expect(loaded.pending).toBe(0);
    expect(fake.rows('entries').map((r) => r.title)).toEqual(['Fine']);
  });
});
