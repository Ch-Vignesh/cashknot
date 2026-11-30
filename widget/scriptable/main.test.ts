import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '../../src/test/fakeSupabase';

/**
 * Runs the real Scriptable script against a stand-in for Scriptable's API
 * (widgets, Keychain, files, WebView, Request) and the in-memory Supabase,
 * to catch mistakes before it reaches the phone. Drawing is only recorded.
 */

const USER = '00000000-0000-4000-8000-000000000001';

type Rec = { kind: string; value?: string; children: Rec[]; [key: string]: unknown };

function node(kind: string, value?: string): Rec & Record<string, unknown> {
  const n: Rec & Record<string, unknown> = { kind, value, children: [] };
  const add = (child: Rec) => {
    n.children.push(child);
    return child;
  };
  Object.assign(n, {
    addText: (t: string) => add(node('text', t)),
    addStack: () => add(node('stack')),
    addSpacer: () => add(node('spacer')),
    addImage: () => add(node('image')),
    layoutHorizontally() {},
    layoutVertically() {},
    centerAlignContent() {},
    topAlignContent() {},
    bottomAlignContent() {},
    setPadding() {},
  });
  return n;
}

const texts = (n: Rec): string[] => [
  ...(n.kind === 'text' && n.value ? [n.value] : []),
  ...n.children.flatMap(texts),
];

let fake: FakeSupabase;
let keychain: Map<string, string>;
let files: Map<string, string>;
let shown: Rec | null;
let opened: string[];
let replies: unknown[];
/** One list of page messages per WebView, in the order they're shown. */
let pages: Array<Array<Record<string, unknown>>>;
let htmls: string[];

function installScriptable(cfg: { runsInWidget: boolean; widgetFamily?: string | null }) {
  class FakeRequest {
    url: string;
    method = 'GET';
    headers: Record<string, string> = {};
    body = '';
    timeoutInterval = 60;
    response: { statusCode: number } | null = null;
    constructor(url: string) {
      this.url = url;
    }
    async loadString() {
      if (fake.offline) throw new Error('The Internet connection appears to be offline.');
      if (this.url.includes('/auth/v1/token')) {
        this.response = { statusCode: 200 };
        return JSON.stringify({
          access_token: 'access',
          refresh_token: 'refresh',
          expires_in: 3600,
          user: { id: USER, email: 'me@example.com' },
        });
      }
      const res = fake.handle({ method: this.method, url: this.url, body: this.body || null });
      this.response = { statusCode: res.status };
      return res.body;
    }
  }
  class FakeWebView {
    private messages: Array<Record<string, unknown>>;
    private close!: () => void;
    constructor() {
      this.messages = pages.shift() ?? [];
    }
    async loadHTML(html: string) {
      htmls.push(html);
    }
    present() {
      return new Promise<void>((resolve) => {
        this.close = resolve;
      });
    }
    evaluateJavaScript(js: string, useCallback?: boolean) {
      if (!useCallback) {
        replies.push(JSON.parse(js.slice('cashknotResult('.length, -1)));
        return Promise.resolve(null);
      }
      const next = this.messages.shift();
      if (next) return Promise.resolve(JSON.stringify(next));
      setTimeout(() => this.close(), 0);
      return new Promise(() => {});
    }
  }
  const fm = {
    documentsDirectory: () => '/docs',
    joinPath: (a: string, b: string) => `${a}/${b}`,
    writeString: (p: string, v: string) => void files.set(p, v),
    readString: (p: string) => files.get(p) ?? '',
    fileExists: (p: string) => files.has(p) || [...files.keys()].some((k) => k.startsWith(`${p}/`)),
    remove: (p: string) => void files.delete(p),
    createDirectory() {},
  };
  Object.assign(globalThis, {
    __CASHKNOT_SUPABASE_URL__: 'https://example.supabase.co',
    __CASHKNOT_SUPABASE_KEY__: 'publishable',
    ListWidget: function ListWidget() {
      return node('widget');
    },
    Color: class {
      constructor(public hex: string) {}
    },
    Font: new Proxy({}, { get: () => () => ({}) }),
    Size: class {
      constructor(
        public width: number,
        public height: number,
      ) {}
    },
    Rect: class {},
    Point: class {},
    Path: class {
      addRoundedRect() {}
    },
    DrawContext: class {
      size = null;
      setFillColor() {}
      addPath() {}
      fillPath() {}
      getImage() {
        return {};
      }
    },
    Request: FakeRequest,
    WebView: FakeWebView,
    Keychain: {
      set: (k: string, v: string) => void keychain.set(k, v),
      get: (k: string) => keychain.get(k),
      contains: (k: string) => keychain.has(k),
      remove: (k: string) => void keychain.delete(k),
    },
    FileManager: { local: () => fm },
    UUID: { string: () => crypto.randomUUID().toUpperCase() },
    Safari: { open: (url: string) => void opened.push(url) },
    URLScheme: { forRunningScript: () => 'scriptable:///run/CashKnot' },
    Script: { setWidget: (w: Rec) => void (shown = w), complete() {}, name: () => 'CashKnot' },
    config: {
      runsInWidget: cfg.runsInWidget,
      runsInAccessoryWidget: false,
      runsInApp: !cfg.runsInWidget,
      widgetFamily: cfg.widgetFamily ?? null,
    },
    args: { queryParameters: {}, widgetParameter: null },
  });
}

let main: typeof import('./main');

// Loading the script (and date-fns) can take a few seconds when the whole suite runs at once.
beforeAll(async () => {
  main = await import('./main');
}, 30_000);

async function run(cfg: { runsInWidget: boolean; widgetFamily?: string | null }) {
  installScriptable(cfg);
  await main.run({ siteUrl: 'https://example.github.io/cashknot/' });
}

const signedIn = () =>
  keychain.set(
    'cashknot.session',
    JSON.stringify({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: 9e9,
      userId: USER,
      email: 'me@example.com',
    }),
  );

beforeEach(() => {
  fake = createFakeSupabase();
  fake.addUser(USER);
  fake.handle({
    method: 'POST',
    url: '/rest/v1/accounts?on_conflict=id',
    body: JSON.stringify([
      {
        id: '00000000-0000-4000-8000-0000000000aa',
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
  keychain = new Map();
  files = new Map();
  shown = null;
  opened = [];
  replies = [];
  pages = [];
  htmls = [];
});

describe('Scriptable widget script', { timeout: 15_000 }, () => {
  it('asks to sign in when there is no login yet', async () => {
    await run({ runsInWidget: true, widgetFamily: 'medium' });
    expect(texts(shown!)).toContain('Sign in to CashKnot');
  });

  it('signs in from the app, then saves an entry from the form', async () => {
    const groceries = String(fake.rows('tags').find((t) => t.name === 'Groceries')!.id);
    pages = [
      [{ type: 'signIn', email: 'me@example.com', password: 'Rupee2026' }],
      [
        {
          type: 'save',
          kind: 'spent',
          amountPaise: 6000,
          title: 'Curd',
          date: '2026-12-01',
          tagId: groceries,
          receivedType: 'cashback',
          accountId: '00000000-0000-4000-8000-0000000000aa',
          toAccountId: '',
        },
        { type: 'open' },
      ],
    ];
    await run({ runsInWidget: false });
    expect(keychain.has('cashknot.session')).toBe(true);
    expect(htmls[1]).toContain('Groceries');
    expect(replies).toEqual([{ ok: true }, expect.objectContaining({ ok: true, synced: true })]);
    expect(fake.rows('entries')).toEqual([
      expect.objectContaining({ title: 'Curd', amount_paise: 6000, tag_ids: [groceries] }),
    ]);
    expect(opened).toEqual(['https://example.github.io/cashknot/']);
  });

  it('draws every size from the account’s numbers', async () => {
    signedIn();
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const groceries = String(fake.rows('tags').find((t) => t.name === 'Groceries')!.id);
    fake.handle({
      method: 'POST',
      url: '/rest/v1/entries?on_conflict=id',
      body: JSON.stringify([
        {
          id: crypto.randomUUID(),
          user_id: USER,
          kind: 'spent',
          amount_paise: 6000,
          title: 'Curd',
          date,
          account_id: '00000000-0000-4000-8000-0000000000aa',
          via: null,
          received_type: null,
          from_account_id: null,
          to_account_id: null,
          tag_ids: [groceries],
          repeat_rule_id: null,
          period_key: null,
          created_at: '2026-12-01T09:00:00Z',
          updated_at: '2026-12-01T09:00:00Z',
          deleted_at: null,
        },
      ]),
    });
    for (const family of ['small', 'medium', 'large', 'accessoryRectangular']) {
      await run({ runsInWidget: true, widgetFamily: family });
      const all = texts(shown!);
      expect(
        all.some((t) => t.includes('₹60')),
        family,
      ).toBe(true);
    }
    await run({ runsInWidget: true, widgetFamily: 'medium' });
    expect(texts(shown!)).toContain('Groceries');
  });

  it('offline: shows the last numbers it loaded, marked offline', async () => {
    signedIn();
    await run({ runsInWidget: true, widgetFamily: 'small' });
    fake.offline = true;
    await run({ runsInWidget: true, widgetFamily: 'small' });
    expect(texts(shown!)).toContain('Offline');
    expect(texts(shown!).some((t) => t.startsWith('Spent in'))).toBe(true);
  });
});
