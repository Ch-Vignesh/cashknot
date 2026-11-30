import { DEFAULT_SETTINGS } from '../db/defaults';
import { isLocalDate } from '../domain/dates';
import { paiseToInput } from '../domain/money';
import type { Entry } from '../domain/types';
import { entriesInMonth, monthOf, totals } from '../domain/calc';
import type { Snapshot } from './backend';
import { toXlsx, type Cell } from './xlsx';

/**
 * Backups: a full JSON copy of every table (with a schema version) and a CSV
 * of entries. Importing checks the file before anything is changed.
 */

export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupCounts {
  entries: number;
  accounts: number;
  tags: number;
  repeatRules: number;
}

export type ParsedBackup =
  | { ok: true; snapshot: Snapshot; counts: BackupCounts; exportedAt: string | null }
  | { ok: false; error: string };

export function toBackupJson(snapshot: Snapshot, now: Date = new Date()): string {
  return JSON.stringify(
    {
      app: 'cashknot',
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: now.toISOString(),
      data: snapshot,
    },
    null,
    2,
  );
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function validEntry(value: unknown): value is Entry {
  if (!isObject(value)) return false;
  const { id, kind, amountPaise, date } = value;
  return (
    typeof id === 'string' &&
    (kind === 'spent' || kind === 'received' || kind === 'transfer') &&
    typeof amountPaise === 'number' &&
    Number.isSafeInteger(amountPaise) &&
    amountPaise > 0 &&
    typeof date === 'string' &&
    isLocalDate(date)
  );
}

const hasId = (value: unknown) => isObject(value) && typeof value.id === 'string';

export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "This file isn't a CashKnot backup (it isn't valid JSON)." };
  }
  if (!isObject(raw) || raw.app !== 'cashknot' || !isObject(raw.data)) {
    return { ok: false, error: "This file isn't a CashKnot backup." };
  }
  const version = raw.schemaVersion;
  if (typeof version !== 'number' || version < 1) {
    return { ok: false, error: 'This backup has no schema version, so it can’t be read safely.' };
  }
  if (version > BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: 'This backup is from a newer version of CashKnot. Update the app first.',
    };
  }

  const { accounts, tags, entries, repeatRules, settings } = raw.data;
  if (![accounts, tags, entries, repeatRules].every(Array.isArray)) {
    return { ok: false, error: 'This backup is missing some of its tables.' };
  }
  const lists = { accounts, tags, entries, repeatRules } as Record<string, unknown[]>;
  const badEntry = (lists.entries ?? []).findIndex((e) => !validEntry(e));
  if (badEntry !== -1) {
    return { ok: false, error: `Entry ${badEntry + 1} in this backup is damaged.` };
  }
  for (const name of ['accounts', 'tags', 'repeatRules'] as const) {
    if (!(lists[name] ?? []).every(hasId)) {
      return {
        ok: false,
        error: `Some ${name === 'repeatRules' ? 'repeat rules' : name} in this backup are damaged.`,
      };
    }
  }

  const snapshot: Snapshot = {
    accounts: accounts as Snapshot['accounts'],
    tags: tags as Snapshot['tags'],
    entries: entries as Snapshot['entries'],
    repeatRules: repeatRules as Snapshot['repeatRules'],
    settings: {
      ...DEFAULT_SETTINGS,
      ...(isObject(settings) ? settings : {}),
    } as Snapshot['settings'],
  };
  return {
    ok: true,
    snapshot,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : null,
    counts: {
      entries: snapshot.entries.filter((e) => e.deletedAt === null).length,
      accounts: snapshot.accounts.length,
      tags: snapshot.tags.length,
      repeatRules: snapshot.repeatRules.length,
    },
  };
}

const CSV_HEADER = [
  'date',
  'type',
  'amount (₹)',
  'title',
  'account',
  'via',
  'from',
  'to',
  'tags',
  'repeats',
];

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** The spec's CSV: date, type, amount (₹), title, account, via, from, to, tags, repeats. */
export function toCsv(snapshot: Snapshot): string {
  const account = new Map(snapshot.accounts.map((a) => [a.id, a.name]));
  const tag = new Map(snapshot.tags.map((t) => [t.id, t.name]));
  const rule = new Map(snapshot.repeatRules.map((r) => [r.id, r.frequency]));
  const rows = snapshot.entries
    .filter((e) => e.deletedAt === null)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .map((e) => {
      const repeats = e.repeatRuleId ? (rule.get(e.repeatRuleId) ?? '') : '';
      const base = [e.date, '', paiseToInput(e.amountPaise), e.title];
      if (e.kind === 'spent') {
        base[1] = 'spent';
        return [
          ...base,
          account.get(e.accountId) ?? '',
          e.via ?? '',
          '',
          '',
          e.tagIds.map((id) => tag.get(id) ?? '').join('; '),
          repeats,
        ];
      }
      if (e.kind === 'received') {
        base[1] = e.receivedType;
        return [...base, account.get(e.accountId) ?? '', e.via ?? '', '', '', '', repeats];
      }
      base[1] = 'transfer';
      return [
        ...base,
        '',
        '',
        account.get(e.fromAccountId) ?? '',
        account.get(e.toAccountId) ?? '',
        '',
        repeats,
      ];
    });
  return [CSV_HEADER, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Spec: remind when the last backup is over 30 days old and 20+ entries were added since. */
export function needsBackupReminder(snapshot: Snapshot, now: Date = new Date()): boolean {
  const last = snapshot.settings.lastBackupAt;
  if (last && now.getTime() - new Date(last).getTime() <= 30 * DAY_MS) return false;
  const since = last ?? '';
  const added = snapshot.entries.filter((e) => e.deletedAt === null && e.createdAt > since).length;
  return added >= 20;
}

const MONEY_IN_NAMES: Record<string, string> = {
  salary: 'Salary',
  interest: 'Interest',
  family: 'From family or friends',
  income: 'Other income',
  cashback: 'Cashback',
  refund: 'Refund',
};

/**
 * An Excel workbook: every entry (with real dates and amounts, so sorting and
 * sums work), and a month-by-month summary.
 */
export function toExcel(snapshot: Snapshot): Uint8Array {
  const account = new Map(snapshot.accounts.map((a) => [a.id, a.name]));
  const tag = new Map(snapshot.tags.map((t) => [t.id, t.name]));
  const rule = new Map(snapshot.repeatRules.map((r) => [r.id, r.frequency]));
  const live = snapshot.entries
    .filter((e) => e.deletedAt === null)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  const header: Cell[] = [
    'Date',
    'Type',
    'Kind',
    'Amount (₹)',
    'Title',
    'Tags',
    'Account',
    'Via',
    'From',
    'To',
    'Repeats',
  ].map((h) => ({ header: h }));
  const entryRows: Cell[][] = live.map((e) => {
    const repeats = e.repeatRuleId ? (rule.get(e.repeatRuleId) ?? '') : '';
    const amount = { money: e.amountPaise / 100 };
    if (e.kind === 'spent') {
      const tags = e.tagIds.map((id) => tag.get(id) ?? '');
      return [
        { date: e.date },
        'Spent',
        tags[0] ?? '',
        amount,
        e.title,
        tags.join('; '),
        account.get(e.accountId) ?? '',
        e.via ?? '',
        '',
        '',
        repeats,
      ];
    }
    if (e.kind === 'received') {
      return [
        { date: e.date },
        'Money in',
        MONEY_IN_NAMES[e.receivedType] ?? e.receivedType,
        amount,
        e.title,
        '',
        account.get(e.accountId) ?? '',
        e.via ?? '',
        '',
        '',
        repeats,
      ];
    }
    return [
      { date: e.date },
      'Transfer',
      '',
      amount,
      e.title,
      '',
      '',
      '',
      account.get(e.fromAccountId) ?? '',
      account.get(e.toAccountId) ?? '',
      repeats,
    ];
  });

  const months = [...new Set(live.map((e) => monthOf(e.date)))].sort();
  const monthRows: Cell[][] = months.map((month) => {
    const sums = totals(entriesInMonth(snapshot.entries, month), snapshot.accounts);
    return [
      month,
      { money: sums.spentPaise / 100 },
      { money: sums.gotBackPaise / 100 },
      { money: sums.actuallySpentPaise / 100 },
      { money: sums.incomePaise / 100 },
      { money: sums.savedPaise / 100 },
    ];
  });

  return toXlsx([
    {
      name: 'Entries',
      rows: [header, ...entryRows],
      widths: [13, 10, 22, 13, 32, 26, 20, 14, 18, 18, 10],
    },
    {
      name: 'Months',
      rows: [
        ['Month', 'Spent', 'Cashback and refunds', 'Actually spent', 'Money in', 'Saved'].map(
          (h) => ({ header: h }),
        ),
        ...monthRows,
      ],
      widths: [10, 14, 22, 16, 14, 14],
    },
  ]);
}
