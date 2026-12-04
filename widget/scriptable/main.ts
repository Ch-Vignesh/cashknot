import { monthOf, RECEIVED_TYPES, shiftMonth } from '../../src/domain/calc';
import { todayLocal } from '../../src/domain/dates';
import { formatPaise, parseAmount } from '../../src/domain/money';
import type { Entry, ReceivedType } from '../../src/domain/types';
import { createApi, WidgetError, type Api, type Http, type Session } from '../../src/widget/api';
import {
  loadForWidget,
  readOutbox,
  saveEntry,
  type KeyValue,
  type Loaded,
  type SessionStore,
} from '../../src/widget/device';
import {
  readBridgeUrl,
  sheetHtml,
  type SheetMessage,
  type SheetModel,
  type SheetRow,
} from '../../src/widget/sheet';
import { widgetView, type WidgetData, type WidgetView } from '../../src/widget/summary';
import { FONT_CSS } from './fonts';

/**
 * The CashKnot widget for Scriptable. The loader script the user pastes into
 * Scriptable downloads this file from the CashKnot site and calls run().
 *
 * In a widget: draws design W2 (home screen) or L3 (lock screen).
 * In the app (the widget was tapped): the quick-add form, design E2.
 */

declare const __CASHKNOT_SUPABASE_URL__: string;
declare const __CASHKNOT_SUPABASE_KEY__: string;

const INK = '#17163A';
const MUTED = '#5B5A7A';
const PRIMARY = '#3D2BE8';
const TRACK = '#EEEDF6';
const WARNING = '#FFF3D1';
const REFRESH_MINUTES = 15;

// ---------- Scriptable plumbing ----------

const http: Http = {
  async request(method, url, headers, body) {
    const req = new Request(url);
    req.method = method;
    req.headers = headers;
    if (body !== undefined) req.body = body;
    req.timeoutInterval = 15;
    const text = await req.loadString();
    return { status: req.response?.statusCode ?? 0, text };
  },
};

function files(): KeyValue {
  const fm = FileManager.local();
  const dir = fm.joinPath(fm.documentsDirectory(), 'cashknot-data');
  if (!fm.fileExists(dir)) fm.createDirectory(dir, true);
  const path = (key: string) => fm.joinPath(dir, key);
  return {
    get: (key) => (fm.fileExists(path(key)) ? fm.readString(path(key)) : null),
    set: (key, value) => fm.writeString(path(key), value),
    remove: (key) => {
      if (fm.fileExists(path(key))) fm.remove(path(key));
    },
  };
}

const SESSION_KEY = 'cashknot.session';

const keychain: SessionStore = {
  get() {
    if (!Keychain.contains(SESSION_KEY)) return null;
    try {
      return JSON.parse(Keychain.get(SESSION_KEY)) as Session;
    } catch {
      return null;
    }
  },
  set: (session) => Keychain.set(SESSION_KEY, JSON.stringify(session)),
  clear: () => {
    if (Keychain.contains(SESSION_KEY)) Keychain.remove(SESSION_KEY);
  },
};

// ---------- Drawing helpers ----------

function canvas(width: number, height: number): DrawContext {
  const ctx = new DrawContext();
  ctx.size = new Size(width, height);
  ctx.opaque = false;
  ctx.respectScreenScale = true;
  return ctx;
}

function rounded(ctx: DrawContext, x: number, y: number, w: number, h: number, color: string) {
  if (w <= 0) return;
  const path = new Path();
  const r = Math.min(h / 2, w / 2);
  path.addRoundedRect(new Rect(x, y, w, h), r, r);
  ctx.addPath(path);
  ctx.setFillColor(new Color(color));
  ctx.fillPath();
}

/** A bar: a track with a filled part (0–1) and an optional marker for "month gone". */
function barImage(
  width: number,
  height: number,
  fill: number,
  color: string,
  track: string,
  marker?: number | null,
) {
  const ctx = canvas(width, height + (marker == null ? 0 : 6));
  const top = marker == null ? 0 : 3;
  rounded(ctx, 0, top, width, height, track);
  rounded(ctx, 0, top, Math.max(height, width * Math.min(1, Math.max(0, fill))), height, color);
  if (marker != null) rounded(ctx, width * Math.min(1, marker) - 1, 0, 2, height + 6, INK);
  return ctx.getImage();
}

/** The tag ribbon: segments in proportion, 2 px apart. */
function ribbonImage(width: number, height: number, view: WidgetView) {
  const ctx = canvas(width, height);
  const total = view.ribbon.reduce((sum, s) => sum + s.amountPaise, 0);
  if (total <= 0) {
    rounded(ctx, 0, 0, width, height, TRACK);
    return ctx.getImage();
  }
  const gap = 2;
  const usable = width - gap * (view.ribbon.length - 1);
  let x = 0;
  for (const s of view.ribbon) {
    const w = Math.max(3, (usable * s.amountPaise) / total);
    const path = new Path();
    path.addRoundedRect(new Rect(x, 0, w, height), 3, 3);
    ctx.addPath(path);
    ctx.setFillColor(new Color(s.color));
    ctx.fillPath();
    x += w + gap;
  }
  return ctx.getImage();
}

function dotImage(color: string, size = 9) {
  const ctx = canvas(size, size);
  rounded(ctx, 0, 0, size, size, color);
  return ctx.getImage();
}

function text(
  parent: ListWidget | WidgetStack,
  value: string,
  font: Font,
  color = INK,
  size?: number,
) {
  const t = parent.addText(value);
  t.font = font;
  t.textColor = new Color(color);
  t.lineLimit = 1;
  if (size) t.minimumScaleFactor = size;
  return t;
}

const addUrl = () => `${URLScheme.forRunningScript()}?action=add`;

// ---------- Widgets ----------

function statusPill(parent: ListWidget | WidgetStack, loaded: Loaded) {
  if (loaded.state !== 'offline' && loaded.pending === 0) return;
  const pill = parent.addStack();
  pill.backgroundColor = new Color(WARNING);
  pill.cornerRadius = 8;
  pill.setPadding(2, 7, 2, 7);
  const label =
    loaded.pending > 0
      ? `${loaded.state === 'offline' ? 'Offline · ' : ''}${loaded.pending} waiting`
      : 'Offline';
  text(pill, label, Font.semiboldRoundedSystemFont(10));
}

function small(w: ListWidget, view: WidgetView, loaded: Loaded) {
  text(w, `Spent in ${view.monthName}`, Font.semiboldRoundedSystemFont(12), MUTED, 0.8);
  w.addSpacer();
  text(w, view.actuallySpent, Font.heavyRoundedSystemFont(30), INK, 0.5);
  w.addSpacer(8);
  w.addImage(ribbonImage(142, 12, view)).imageSize = new Size(142, 12);
  w.addSpacer();
  if (loaded.state === 'offline' || loaded.pending > 0) statusPill(w, loaded);
  else text(w, view.footer, Font.mediumRoundedSystemFont(11), MUTED, 0.8);
}

function medium(w: ListWidget, view: WidgetView, loaded: Loaded) {
  const row = w.addStack();
  row.layoutHorizontally();
  const left = row.addStack();
  left.layoutVertically();
  const top = left.addStack();
  top.centerAlignContent();
  text(top, `Spent in ${view.monthName}`, Font.semiboldRoundedSystemFont(12), MUTED, 0.8);
  left.addSpacer();
  text(left, view.actuallySpent, Font.heavyRoundedSystemFont(30), INK, 0.5);
  left.addSpacer(8);
  left.addImage(ribbonImage(170, 12, view)).imageSize = new Size(170, 12);
  left.addSpacer();
  if (loaded.state === 'offline' || loaded.pending > 0) statusPill(left, loaded);
  else
    text(
      left,
      view.budget ? `${view.budget.left} left of ${view.budget.total}` : view.footer,
      Font.mediumRoundedSystemFont(11),
      MUTED,
      0.8,
    );
  row.addSpacer(16);
  const legend = row.addStack();
  legend.layoutVertically();
  legend.size = new Size(130, 0);
  legend.addSpacer();
  for (const tag of view.topTags.slice(0, 4)) {
    const line = legend.addStack();
    line.centerAlignContent();
    line.addImage(dotImage(tag.color)).imageSize = new Size(9, 9);
    line.addSpacer(7);
    text(line, tag.name, Font.mediumRoundedSystemFont(12), INK, 0.8);
    line.addSpacer();
    text(line, tag.label, Font.mediumRoundedSystemFont(12), MUTED, 0.8);
    legend.addSpacer(8);
  }
  if (view.topTags.length === 0)
    text(legend, 'Nothing spent yet', Font.mediumRoundedSystemFont(12), MUTED);
  legend.addSpacer();
}

function large(w: ListWidget, view: WidgetView, loaded: Loaded) {
  const head = w.addStack();
  head.centerAlignContent();
  text(head, view.monthName, Font.semiboldRoundedSystemFont(13), MUTED);
  head.addSpacer();
  if (loaded.state === 'offline' || loaded.pending > 0) statusPill(head, loaded);
  else if (view.comparison)
    text(head, view.comparison, Font.mediumRoundedSystemFont(12), MUTED, 0.7);
  w.addSpacer(6);
  const amount = w.addStack();
  amount.bottomAlignContent();
  text(amount, view.actuallySpent, Font.heavyRoundedSystemFont(38), INK, 0.6);
  amount.addSpacer(8);
  text(amount, 'actually spent', Font.mediumRoundedSystemFont(13), MUTED);
  w.addSpacer(12);

  const top = view.topTags.slice(0, 5);
  const biggest = top[0]?.amountPaise ?? 1;
  for (const tag of top) {
    const line = w.addStack();
    line.centerAlignContent();
    const name = line.addStack();
    name.size = new Size(84, 0);
    text(name, tag.name, Font.mediumRoundedSystemFont(13), INK, 0.8);
    name.addSpacer();
    line.addImage(barImage(140, 8, tag.amountPaise / biggest, tag.color, TRACK)).imageSize =
      new Size(140, 8);
    line.addSpacer();
    text(line, tag.label, Font.boldRoundedSystemFont(13), INK, 0.8);
    w.addSpacer(9);
  }
  if (top.length === 0)
    text(w, 'Nothing spent yet this month.', Font.mediumRoundedSystemFont(13), MUTED);
  w.addSpacer();

  if (view.budget) {
    const b = view.budget;
    w.addImage(
      barImage(
        300,
        8,
        b.usedPercent / 100,
        PRIMARY,
        '#E7E6F2',
        b.monthGonePercent == null ? null : b.monthGonePercent / 100,
      ),
    ).imageSize = new Size(300, 14);
    w.addSpacer(6);
    text(
      w,
      `${b.left} left${b.perDay ? `, about ${b.perDay} a day` : ''}`,
      Font.mediumRoundedSystemFont(12),
      MUTED,
      0.8,
    );
    w.addSpacer(10);
  }
  const button = w.addStack();
  button.backgroundColor = new Color(PRIMARY);
  button.cornerRadius = 20;
  button.setPadding(11, 0, 11, 0);
  button.url = addUrl();
  button.addSpacer();
  text(button, '+  Add an entry', Font.heavyRoundedSystemFont(14), '#FFFFFF');
  button.addSpacer();
}

function lock(w: ListWidget, view: WidgetView | null, loaded: Loaded, family: string) {
  w.addAccessoryWidgetBackground = family !== 'accessoryInline';
  if (!view) {
    text(
      w,
      loaded.state === 'signed-out' ? 'CashKnot: sign in' : 'CashKnot',
      Font.semiboldRoundedSystemFont(12),
      '#FFFFFF',
    );
    return;
  }
  if (family === 'accessoryInline') {
    text(
      w,
      `${view.actuallySpent} · ${view.budget ? `${view.budget.usedPercent}% of budget` : view.monthName}`,
      Font.semiboldRoundedSystemFont(12),
      '#FFFFFF',
    );
    return;
  }
  if (family === 'accessoryCircular') {
    text(
      w,
      view.budget ? `${view.budget.usedPercent}%` : '₹',
      Font.heavyRoundedSystemFont(16),
      '#FFFFFF',
    );
    text(w, 'budget', Font.semiboldRoundedSystemFont(9), '#FFFFFF');
    return;
  }
  // L3: month spent with a thin budget bar.
  w.setPadding(6, 10, 6, 10);
  text(
    w,
    `${view.monthName} spent${loaded.pending > 0 ? ` · ${loaded.pending} waiting` : ''}`,
    Font.semiboldRoundedSystemFont(11),
    '#FFFFFF',
    0.8,
  );
  text(w, view.actuallySpent, Font.heavyRoundedSystemFont(20), '#FFFFFF', 0.6);
  w.addSpacer(4);
  const used = view.budget ? view.budget.usedPercent / 100 : 0;
  w.addImage(barImage(140, 5, used, '#FFFFFF', '#FFFFFF4D')).imageSize = new Size(140, 5);
}

function signedOut(w: ListWidget, loaded: Loaded) {
  text(w, 'CashKnot', Font.heavyRoundedSystemFont(16), PRIMARY);
  w.addSpacer();
  text(
    w,
    loaded.state === 'signed-out' ? 'Sign in to CashKnot' : 'Connect once to load',
    Font.heavyRoundedSystemFont(18),
    INK,
    0.7,
  );
  text(w, 'Tap to open', Font.mediumRoundedSystemFont(12), MUTED);
  w.url = URLScheme.forRunningScript();
}

export function buildWidget(family: string, loaded: Loaded, today: string): ListWidget {
  const w = new ListWidget();
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);
  const view = loaded.data ? widgetView(loaded.data, today) : null;
  if (family.startsWith('accessory')) {
    lock(w, view, loaded, family);
    w.url = addUrl();
    return w;
  }
  w.backgroundColor = new Color('#FFFFFF');
  w.setPadding(14, 14, 14, 14);
  if (!view) {
    signedOut(w, loaded);
    return w;
  }
  w.url = addUrl();
  if (family === 'small') small(w, view, loaded);
  else if (family === 'large' || family === 'extraLarge') large(w, view, loaded);
  else medium(w, view, loaded);
  return w;
}

// ---------- The tap-to-add form ----------

function rowsFor(data: WidgetData, today: string, waiting: ReadonlySet<string>): SheetRow[] {
  const tags = new Map(data.tags.map((t) => [t.id, t]));
  const accounts = new Map(data.accounts.map((a) => [a.id, a.name]));
  const LABELS: Record<string, string> = {
    salary: 'Salary',
    interest: 'Interest',
    family: 'From family or friends',
    income: 'Other income',
    cashback: 'Cashback',
    refund: 'Refund',
  };
  return data.entries
    .filter((e) => e.date === today && e.deletedAt === null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((e): SheetRow => {
      if (e.kind === 'spent') {
        const tag = tags.get(e.tagIds[0] ?? '');
        const title = e.title || tag?.name || 'Spent';
        return {
          letter: title.charAt(0).toUpperCase(),
          title,
          sub: `${tag?.name ?? 'Unknown'}, ${accounts.get(e.accountId) ?? 'Account'}`,
          amount: formatPaise(e.amountPaise),
          color: tag?.color ?? '#C9C9D6',
          waiting: waiting.has(e.id),
        };
      }
      if (e.kind === 'received') {
        const label = LABELS[e.receivedType] ?? 'Money in';
        return {
          letter: '+',
          title: e.title || label,
          sub: `${label} to ${accounts.get(e.accountId) ?? 'Account'}`,
          amount: `+${formatPaise(e.amountPaise)}`,
          color: '#7FE3C1',
          waiting: waiting.has(e.id),
        };
      }
      return {
        letter: '⇄',
        title: e.title || 'Transfer',
        sub: `${accounts.get(e.fromAccountId) ?? 'Account'} to ${accounts.get(e.toAccountId) ?? 'Account'}`,
        amount: formatPaise(e.amountPaise),
        color: '#C9CCE0',
        waiting: waiting.has(e.id),
      };
    });
}

function sheetModel(
  data: WidgetData,
  today: string,
  yesterday: string,
  offline: boolean,
  waiting: ReadonlySet<string>,
): SheetModel {
  const tags = data.tags
    .filter((t) => !t.archived)
    .sort((a, b) => Number(a.isSystem) - Number(b.isSystem) || a.sortOrder - b.sortOrder);
  const accounts = data.accounts
    .filter((a) => !a.archived)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const last = accounts.find((a) => a.id === data.settings.lastUsedAccountId);
  const bank = accounts.find((a) => a.name.trim().toLowerCase() === 'bank');
  return {
    tags: tags.map((t) => ({ id: t.id, name: t.name, color: t.color })),
    unknownTagId: tags.find((t) => t.isSystem)?.id ?? tags[0]?.id ?? '',
    accounts: accounts.map((a) => ({ id: a.id, name: a.name })),
    defaultAccountId: (last ?? bank ?? accounts[0])?.id ?? '',
    today,
    yesterday,
    offline,
    todayRows: rowsFor(data, today, waiting),
  };
}

function entryFrom(msg: Extract<SheetMessage, { type: 'save' }>): Entry {
  const now = new Date().toISOString();
  const base = {
    id: UUID.string().toLowerCase(),
    amountPaise: msg.amountPaise,
    title: msg.title.slice(0, 120),
    date: msg.date,
    repeatRuleId: null,
    periodKey: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  if (msg.kind === 'received') {
    const type = (RECEIVED_TYPES as readonly string[]).includes(msg.receivedType)
      ? (msg.receivedType as ReceivedType)
      : 'income';
    return { ...base, kind: 'received', receivedType: type, accountId: msg.accountId, via: null };
  }
  if (msg.kind === 'transfer') {
    return {
      ...base,
      kind: 'transfer',
      fromAccountId: msg.accountId,
      toAccountId: msg.toAccountId,
    };
  }
  return { ...base, kind: 'spent', accountId: msg.accountId, via: null, tagIds: [msg.tagId] };
}

// ---------- In the app ----------

type SaveMessage = Extract<SheetMessage, { type: 'save' }>;

/** A native message box. */
async function notice(title: string, message: string) {
  const alert = new Alert();
  alert.title = title;
  alert.message = message;
  alert.addAction('OK');
  await alert.presentAlert();
}

/**
 * Asks for the CashKnot email and password in a native alert until sign-in
 * works or the person cancels. Only the login token is kept, in the Keychain.
 */
async function signIn(api: Api): Promise<boolean> {
  let message =
    'Use your CashKnot email and password. Only a login token is kept, in this iPhone’s Keychain.';
  let email = '';
  for (;;) {
    const alert = new Alert();
    alert.title = 'Sign in to CashKnot';
    alert.message = message;
    alert.addTextField('Email', email).setEmailAddressKeyboard();
    alert.addSecureTextField('Password', '');
    alert.addAction('Sign in');
    alert.addCancelAction('Not now');
    if ((await alert.presentAlert()) === -1) return false;
    email = alert.textFieldValue(0).trim();
    const password = alert.textFieldValue(1);
    if (!email || !password) {
      message = 'Enter your email and password.';
      continue;
    }
    try {
      keychain.set(await api.signIn(email, password));
      return true;
    } catch (error) {
      message = error instanceof WidgetError ? error.message : 'Couldn’t sign in. Try again.';
    }
  }
}

/**
 * Shows the quick-add form and handles its messages until it's closed.
 * The page's messages arrive as blocked load requests, so nothing is kept
 * waiting inside the WebView while it's on screen. Resolves with whether
 * the page ever sent a message, which shows it loaded and can talk to us.
 */
async function showForm(
  html: string,
  onMessage: (msg: SheetMessage, reply: (value: object) => Promise<void>) => Promise<void>,
): Promise<boolean> {
  const view = new WebView();
  let heard = false;
  let work = Promise.resolve();
  const reply = async (value: object) => {
    await view.evaluateJavaScript(`cashknotResult(${JSON.stringify(value)})`, false);
  };
  view.shouldAllowRequest = (request) => {
    const msg = readBridgeUrl(request.url);
    if (msg === undefined) return true;
    heard = true;
    if (msg && msg.type !== 'ready')
      work = work
        .then(() => onMessage(msg, reply))
        .catch((error: unknown) => console.error(`CashKnot: ${String(error)}`));
    return false;
  };
  await view.loadHTML(html);
  await view.present(false);
  await work;
  return heard;
}

/**
 * The short way to add an expense with native alerts, for when the form
 * can't show on this iPhone: amount and title, then a tag. Saves for today
 * from the usual account.
 */
async function quickAddNative(model: SheetModel, save: (msg: SaveMessage) => Promise<boolean>) {
  if (!model.defaultAccountId) {
    await notice('Add an account first', 'Open CashKnot, add an account, then try again.');
    return;
  }
  let message = 'For today, from your usual account.';
  let amount = '';
  let title = '';
  let amountPaise: number;
  for (;;) {
    const alert = new Alert();
    alert.title = 'New expense';
    alert.message = message;
    alert.addTextField('Amount, like 340.50', amount).setDecimalPadKeyboard();
    alert.addTextField('What was it for?', title);
    alert.addAction('Next');
    alert.addCancelAction('Cancel');
    if ((await alert.presentAlert()) === -1) return;
    amount = alert.textFieldValue(0);
    title = alert.textFieldValue(1).trim();
    const parsed = parseAmount(amount);
    if (parsed.ok) {
      amountPaise = parsed.paise;
      break;
    }
    message = 'Enter an amount like 340 or 340.50.';
  }
  const pick = new Alert();
  pick.title = 'Tag';
  pick.message = title ? `${formatPaise(amountPaise)}, ${title}` : formatPaise(amountPaise);
  for (const tag of model.tags) pick.addAction(tag.name);
  pick.addCancelAction('Cancel');
  const index = await pick.presentSheet();
  if (index === -1) return;
  const synced = await save({
    type: 'save',
    kind: 'spent',
    amountPaise,
    title,
    date: model.today,
    tagId: model.tags[index]?.id ?? model.unknownTagId,
    receivedType: 'cashback',
    accountId: model.defaultAccountId,
    toAccountId: '',
  });
  await notice(
    'Saved',
    synced
      ? 'The widget and website show it in a moment.'
      : 'Saved on this phone. It syncs when you’re back online.',
  );
}

function previousDay(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() - 1);
  return todayLocal(d);
}

/** The widget was tapped, or the script was run in Scriptable. */
async function runInApp(
  api: Api,
  kv: KeyValue,
  load: () => Promise<Loaded>,
  today: string,
  siteUrl: string,
) {
  console.log('CashKnot: starting');
  if (!keychain.get() && !(await signIn(api))) return;
  let loaded = await load();
  if (loaded.state === 'signed-out') {
    if (!(await signIn(api))) return;
    loaded = await load();
  }
  if (!loaded.data) {
    await notice(
      'Connect once to finish',
      'The widget needs the internet one time to load your accounts and tags. After that, adding works offline too.',
    );
    return;
  }
  const data = loaded.data;
  const waiting = new Set(readOutbox(kv).map((e) => e.id));
  const model = sheetModel(data, today, previousDay(today), loaded.state === 'offline', waiting);

  const save = async (msg: SaveMessage) => {
    const entry = entryFrom(msg);
    const { synced } = await saveEntry(api, kv, keychain, entry);
    data.entries.push(entry);
    if (!synced) waiting.add(entry.id);
    else
      for (const id of [...waiting])
        if (!readOutbox(kv).some((e) => e.id === id)) waiting.delete(id);
    return synced;
  };

  console.log('CashKnot: showing the add form');
  const heard = await showForm(sheetHtml(model, FONT_CSS), async (msg, reply) => {
    if (msg.type === 'open') {
      Safari.open(siteUrl);
      return;
    }
    if (msg.type !== 'save') return;
    try {
      const synced = await save(msg);
      await reply({ ok: true, synced, todayRows: rowsFor(data, today, waiting) });
    } catch (error) {
      await reply({
        ok: false,
        message: error instanceof Error ? error.message : 'Couldn’t save. Try again.',
      });
    }
  });
  if (heard) return;

  console.log('CashKnot: the add form never reported back');
  const offer = new Alert();
  offer.title = 'The add form didn’t load';
  offer.message = 'Add an expense with a few quick questions instead?';
  offer.addAction('Add an expense');
  offer.addCancelAction('Close');
  if ((await offer.presentAlert()) === 0) await quickAddNative(model, save);
}

export async function run(context: { siteUrl: string }): Promise<void> {
  const api = createApi(http, __CASHKNOT_SUPABASE_URL__, __CASHKNOT_SUPABASE_KEY__);
  const kv = files();
  const today = todayLocal();
  const from = `${shiftMonth(monthOf(today), -1)}-01`;

  const load = () =>
    loadForWidget(api, kv, keychain, from).catch((): Loaded => ({
      state: 'offline',
      data: null,
      pending: readOutbox(kv).length,
      updatedAt: null,
    }));

  if (config.runsInWidget) {
    Script.setWidget(buildWidget(config.widgetFamily ?? 'medium', await load(), today));
    Script.complete();
    return;
  }

  // Scriptable doesn't always show errors from async code, so say what went wrong.
  try {
    await runInApp(api, kv, load, today, context.siteUrl);
  } catch (error) {
    console.error(error);
    await notice(
      'CashKnot hit a problem',
      `${error instanceof Error ? error.message : String(error)}\n\nIf it keeps happening, take a screenshot of this.`,
    );
  }
  Script.complete();
}
