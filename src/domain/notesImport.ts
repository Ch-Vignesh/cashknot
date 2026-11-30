import type { LocalDate, Paise, ReceivedType } from './types';

/**
 * Reads spending notes kept as plain text, one line per amount:
 *
 *   october
 *   01-10-2026
 *   195 - eggs - D
 *   2.1 - CB - C
 *   04
 *   2020 - Fuel - CC - D
 *   60000 - savings - CUB bank - No C/D
 *
 * D is money out, C is money in, "No C/D" a move between own accounts. CC
 * means paid with the credit card, CB cashback, UK unknown. Day lines ("04")
 * keep the month and year of the last full date or month name.
 *
 * Pure TypeScript: the result is a list of drafts that the import screen
 * shows for checking before anything is saved.
 */

/** Accounts the notes refer to, by role. Names are chosen on the import screen. */
export type AccountRole =
  'bank' | 'card' | 'wallet' | 'payLater' | 'slice' | 'cub' | 'federal' | 'post' | 'savings';

export type DraftTarget =
  | { kind: 'spent'; tag: string; account: AccountRole }
  | { kind: 'received'; receivedType: ReceivedType; account: AccountRole }
  | { kind: 'transfer'; from: AccountRole; to: AccountRole };

export interface Draft {
  /** 1-based line in the pasted text. */
  line: number;
  raw: string;
  date: LocalDate;
  amountPaise: Paise;
  title: string;
  target: DraftTarget;
  /** Why this one deserves a second look, or null when it's clear. */
  check: string | null;
  /** For "savings" transfers: the savings account's name, e.g. "Car savings". */
  savingsName?: string;
}

export interface SkippedLine {
  line: number;
  raw: string;
  reason: string;
}

export interface NotesResult {
  drafts: Draft[];
  skipped: SkippedLine[];
}

export const UNKNOWN_TAG = 'Unknown';
export const FAMILY_TAG = 'Family & friends';

const MONTH_NAMES = [
  ['january', 'jan'],
  ['february', 'feb'],
  ['march', 'mar'],
  ['april', 'apr'],
  ['may'],
  ['june', 'jun'],
  ['july', 'jul'],
  ['august', 'aug'],
  ['september', 'sept', 'sep'],
  ['october', 'oct'],
  ['november', 'nov'],
  ['december', 'dec'],
] as const;

/** Lower case, punctuation as spaces, single spaces, padded so phrases match whole words. */
function normalize(text: string): string {
  return ` ${text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
}

const has = (norm: string, ...phrases: string[]) => phrases.some((p) => norm.includes(` ${p} `));

/** Tags in the order they're tried: the first that matches wins. */
const TAG_RULES: ReadonlyArray<[string, readonly string[]]> = [
  [FAMILY_TAG, ['sent to', 'sent for', 'gave to', 'given to', 'gift to']],
  [
    'Subscriptions',
    ['netflix', 'spotify', 'icloud', 'subscription', 'prime', 'hotstar', 'youtube', 'gym'],
  ],
  ['Fun', ['movie', 'movies', 'cinema', 'popcorn', 'game', 'coc', 'party', 'balloons', 'sparkles']],
  [
    'Travel',
    [
      'fuel',
      'petrol',
      'diesel',
      'desiel',
      'fastag',
      'fasttag',
      'train',
      'ticket',
      'tickets',
      'ticktes',
      'bus',
      'auto',
      'cab',
      'uber',
      'ola',
      'metro',
      'parking',
      'toll',
      'flight',
      'travel',
      'ttd',
      'darshan',
    ],
  ],
  [
    'Personal',
    [
      'doctor',
      'medicine',
      'medicines',
      'medical',
      'tablets',
      'tests',
      'hospital',
      'pharmacy',
      'ors',
      'haircut',
      'cutting',
      'salon',
      'iron',
      'donation',
      'sunscreen',
      'tip',
    ],
  ],
  [
    'Bills',
    [
      'insurance',
      'lic',
      'recharge',
      'fee',
      'fees',
      'charges',
      'bill',
      'rent',
      'emi',
      'electricity',
      'internet',
      'wifi',
      'interest',
      'surcharge',
    ],
  ],
  ['Travel', ['car', 'bike', 'scooty', 'chain service', 'vehicle']],
  ['Groceries', ['instamart', 'amazon now', 'kirana', 'groceries', 'grocery', 'grocessary']],
  [
    'Food',
    [
      'badam milk',
      'ice cream',
      'icecream',
      'breakfast',
      'break fast',
      'tiffin',
      'tiffins',
      'kfc',
      'snacks',
      'tea',
      'coffee',
      'juice',
      'soda',
      'drink',
      'drinks',
      'chips',
      'sweets',
      'cake',
      'rotis',
      'food',
      'zomato',
      'swiggy',
      'water',
      'coconut',
      'lunch',
      'dinner',
    ],
  ],
  [
    'Groceries',
    [
      'curd',
      'milk',
      'egg',
      'eggs',
      'veg',
      'veggies',
      'vegetables',
      'banana',
      'bananas',
      'fruit',
      'fruits',
      'chicken',
      'fish',
      'paneer',
      'rice',
      'flour',
      'wheat',
      'spices',
      'tamarind',
      'salt',
      'ghee',
      'bread',
      'mill',
      'soap',
      'soaps',
      'wash',
      'agarbatti',
      'deepams',
      'oil',
    ],
  ],
  [
    'Shopping',
    [
      'shopping',
      'order',
      'tshirt',
      'shirt',
      'saree',
      'cloth',
      'cloths',
      'clothes',
      'bag',
      'gift card',
      'gripper',
      'laptop',
      'protein powder',
      'protein',
      'accessories',
      'pots',
      'flowerpots',
      'plants',
      'flowers',
      'wd40',
    ],
  ],
];

/** Words that only describe how money moved; they're dropped from titles. */
const FLAG_PARTS = new Set(['d', 'c', 'cc', 'cb', 'uk', 'no c d', 'no cd']);

function tagFor(norm: string): { tag: string; guessed: boolean } {
  if (has(norm, 'uk', 'unknown')) return { tag: UNKNOWN_TAG, guessed: false };
  for (const [tag, words] of TAG_RULES) if (has(norm, ...words)) return { tag, guessed: false };
  return { tag: UNKNOWN_TAG, guessed: true };
}

function capitalise(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function toPaise(text: string): Paise | null {
  const value = Number(text.replace(/,/g, ''));
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100);
}

const pad = (n: number) => String(n).padStart(2, '0');

type Direction = 'D' | 'C' | 'move' | null;

function directionOf(part: string): Direction {
  const p = normalize(part).trim();
  if (p === 'd') return 'D';
  if (p === 'c') return 'C';
  if (/^(so )?no (c d|cd|credit debit)( .*)?$/.test(p) || p.includes('no credit debit'))
    return 'move';
  return null;
}

interface Parsed {
  line: number;
  raw: string;
  date: LocalDate;
  amountPaise: Paise;
  parts: string[];
  direction: Direction;
}

/** Splits the text into dated amount lines; everything else is reported as skipped. */
function readLines(text: string, defaultYear: number): { lines: Parsed[]; skipped: SkippedLine[] } {
  const lines: Parsed[] = [];
  const skipped: SkippedLine[] = [];
  let year = defaultYear;
  let month: number | null = null;
  let day: number | null = null;

  text.split(/\r?\n/).forEach((rawLine, index) => {
    const raw = rawLine.trim();
    const line = index + 1;
    if (!raw) return;

    // 01-10-2026, 1/10/2026
    const full = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b(.*)$/);
    if (full) {
      day = Number(full[1]);
      month = Number(full[2]);
      year = Number(full[3]);
      if ((full[4] ?? '').trim()) skipped.push({ line, raw, reason: 'Only the date was read' });
      return;
    }

    // "04", "1", "15 :"
    const dayOnly = raw.match(/^(\d{1,2})\s*[:.]?$/);
    if (dayOnly) {
      day = Number(dayOnly[1]);
      return;
    }

    // Month names: "october", "SEPTEMBER EXPENSES :", "November 1 :"
    if (/^[a-z]/i.test(raw)) {
      const norm = normalize(raw);
      const firstWord = norm.trim().split(' ')[0] ?? '';
      const found = MONTH_NAMES.findIndex((names) =>
        (names as readonly string[]).includes(firstWord),
      );
      if (found !== -1 && !/total/i.test(raw)) {
        month = found + 1;
        const yearMatch = raw.match(/\b(20\d{2})\b/);
        if (yearMatch) year = Number(yearMatch[1]);
        const dayMatch = norm.match(/ (\d{1,2}) /);
        day = dayMatch ? Number(dayMatch[1]) : null;
        return;
      }
      skipped.push({ line, raw, reason: 'A note, not an amount' });
      return;
    }

    // Amount lines: "195 - eggs - D", "2 apay - Cb - C", "55+40+30 = 125- veggies - D"
    const amount = raw.match(
      /^(\d[\d,]*(?:\.\d+)?)((?:\s*\+\s*\d[\d,]*(?:\.\d+)?)*)(?:\s*=\s*(\d[\d,]*(?:\.\d+)?))?\s*(?:[-–:]\s*|\s+)?(.*)$/,
    );
    if (!amount) {
      skipped.push({ line, raw, reason: 'No amount at the start' });
      return;
    }
    let paise: Paise | null;
    if (amount[3]) paise = toPaise(amount[3]);
    else if (amount[2]) {
      const sum = [amount[1] ?? '0', ...amount[2].split('+').slice(1)].reduce(
        (total, n) => total + Number(n.replace(/,/g, '').trim()),
        0,
      );
      paise = toPaise(String(sum));
    } else paise = toPaise(amount[1] ?? '');
    if (paise === null) {
      skipped.push({ line, raw, reason: 'The amount isn’t above zero' });
      return;
    }
    if (month === null || day === null) {
      skipped.push({ line, raw, reason: 'No date above this line' });
      return;
    }
    const date = `${year}-${pad(month)}-${pad(day)}`;
    if (new Date(year, month - 1, day).getDate() !== day) {
      skipped.push({ line, raw, reason: 'The date above isn’t a real date' });
      return;
    }

    const parts = (amount[4] ?? '')
      .split(/\s+-\s*|\s*-\s+|-(?=[a-z]+$)|(?<=[a-z)])-(?=[a-z])/i)
      .map((p) => p.trim())
      .filter(Boolean);
    let direction: Direction = null;
    const last = parts.at(-1);
    if (last !== undefined) {
      direction = directionOf(last);
      if (direction) parts.pop();
    }
    lines.push({ line, raw, date, amountPaise: paise, parts, direction });
  });
  return { lines, skipped };
}

/** The savings account a "No C/D" or "savings" line names. */
function savingsTarget(norm: string): { role: AccountRole; name?: string } | null {
  if (has(norm, 'cub')) return { role: 'cub' };
  if (has(norm, 'fed', 'federal')) return { role: 'federal' };
  if (has(norm, 'post', 'post office', 'india post', 'indian post')) return { role: 'post' };
  if (has(norm, 'wallet', 'apay', 'amazon pay')) return { role: 'wallet' };
  if (has(norm, 'slice')) return { role: 'slice' };
  return null;
}

function classify(p: Parsed): Draft {
  const text = p.parts.join(' - ');
  const norm = normalize(text);
  const title = capitalise(
    p.parts.filter((part) => !FLAG_PARTS.has(normalize(part).trim())).join(' - '),
  );
  const base = { line: p.line, raw: p.raw, date: p.date, amountPaise: p.amountPaise, title };
  const out = (target: DraftTarget, check: string | null = null, extra: Partial<Draft> = {}) => ({
    ...base,
    target,
    check,
    ...extra,
  });

  const cc = has(norm, 'cc', 'credit card');
  const apay = has(norm, 'apay', 'amazon pay', 'wallet') && !has(norm, 'later', 'paylater');
  const repay = has(norm, 'repay', 'repayment', 'repaid', 'repayed');
  const cashback = has(norm, 'cb', 'cashback');
  const missing = p.direction === null;

  // Moves between own accounts.
  if (p.direction === 'move') {
    const to = savingsTarget(norm);
    return to
      ? out({ kind: 'transfer', from: 'bank', to: to.role })
      : out({ kind: 'transfer', from: 'bank', to: 'savings' }, 'Which account did this go to?', {
          savingsName: 'Savings',
        });
  }
  if (repay && p.direction !== 'C') {
    if (has(norm, 'slice')) return out({ kind: 'transfer', from: 'bank', to: 'slice' });
    if (has(norm, 'later', 'paylater', 'apay', 'amazon pay', 'amazon')) {
      return out({ kind: 'transfer', from: 'bank', to: 'payLater' });
    }
    return out(
      { kind: 'transfer', from: 'bank', to: 'card' },
      cc ? null : 'Repaid the credit card? Change it if not.',
    );
  }
  if (has(norm, 'savings') && p.direction === 'C') {
    const named = p.parts.find((part) => /savings/i.test(part))?.trim() ?? 'Savings';
    return out({ kind: 'transfer', from: 'savings', to: 'bank' }, null, {
      savingsName: capitalise(named.toLowerCase()),
    });
  }
  if (has(norm, 'slice') && p.direction === 'D' && !has(norm, 'interest')) {
    return out(
      { kind: 'transfer', from: 'bank', to: 'slice' },
      'Moved to Slice? Change it if not.',
    );
  }

  // Money in.
  const looksIn = cashback || has(norm, 'refund', 'return', 'salary', 'earnings', 'earning');
  // Interest is money in even when marked D (people's own totals count it as credit).
  const interestD = p.direction === 'D' && has(norm, 'interest') && !has(norm, 'credit card');
  if (p.direction === 'C' || (missing && looksIn) || interestD) {
    const check = missing
      ? 'No D or C: read as money in.'
      : interestD
        ? 'Interest marked D: read as interest received.'
        : null;
    const into = (type: ReceivedType, account: AccountRole = 'bank', c = check) =>
      out({ kind: 'received', receivedType: type, account }, c);
    if (has(norm, 'refund', 'return')) return into('refund', apay ? 'wallet' : 'bank');
    if (cashback) {
      const account: AccountRole = apay ? 'wallet' : cc || has(norm, 'sbi') ? 'card' : 'bank';
      return into('cashback', account);
    }
    if (has(norm, 'interest')) return into('interest');
    if (has(norm, 'salary')) return into('salary');
    if (has(norm, 'earnings', 'earning')) return into('income');
    if (has(norm, 'sent', 'gave', 'repaid', 'repayed', 'back', 'cash', 'gift')) {
      return into('family');
    }
    return into('income', apay ? 'wallet' : 'bank', check ?? 'What kind of money in was this?');
  }

  // Money out.
  const { tag, guessed } = tagFor(norm);
  const account: AccountRole = cc ? 'card' : 'bank';
  const check = missing
    ? 'No D or C: read as spending.'
    : guessed
      ? 'Tag guessed as Unknown.'
      : null;
  return out({ kind: 'spent', tag, account }, check);
}

/** Same day, same amount, same words, one D and one C: really one move between accounts. */
function pairUp(lines: Parsed[]): Array<Parsed | { pair: [Parsed, Parsed] }> {
  const used = new Set<number>();
  const result: Array<Parsed | { pair: [Parsed, Parsed] }> = [];
  lines.forEach((a, i) => {
    if (used.has(i)) return;
    if (a.direction === 'D' || a.direction === 'C') {
      const j = lines.findIndex(
        (b, k) =>
          k > i &&
          !used.has(k) &&
          b.date === a.date &&
          b.amountPaise === a.amountPaise &&
          b.direction !== a.direction &&
          (b.direction === 'D' || b.direction === 'C') &&
          normalize(b.parts.join(' ')) === normalize(a.parts.join(' ')),
      );
      if (j !== -1) {
        used.add(i).add(j);
        const b = lines[j]!;
        result.push({ pair: a.direction === 'D' ? [a, b] : [b, a] });
        return;
      }
    }
    result.push(a);
  });
  return result;
}

/** Reads pasted notes into drafts, oldest first, with any lines it couldn't use. */
export function parseNotes(text: string, defaultYear: number): NotesResult {
  const { lines, skipped } = readLines(text, defaultYear);
  const drafts = pairUp(lines).map((item) => {
    if (!('pair' in item)) return classify(item);
    const [out] = item.pair;
    const norm = normalize(out.parts.join(' '));
    const to = savingsTarget(norm);
    return {
      line: out.line,
      raw: `${item.pair[0].raw} / ${item.pair[1].raw}`,
      date: out.date,
      amountPaise: out.amountPaise,
      title: capitalise(out.parts.join(' - ')),
      target: { kind: 'transfer' as const, from: 'bank' as const, to: to?.role ?? 'wallet' },
      check: to ? null : 'A D and a C of the same amount: read as one move.',
    };
  });
  drafts.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.line - b.line));
  return { drafts, skipped };
}
