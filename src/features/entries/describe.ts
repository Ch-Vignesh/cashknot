import { addDays, format } from 'date-fns';
import type { MonthKey } from '../../domain/calc';
import { parseLocalDate, todayLocal, toLocalDate } from '../../domain/dates';
import type { Account, Entry, LocalDate, ReceivedType, RepeatRule, Tag } from '../../domain/types';

/** Everything a list row, table row or day panel shows for one entry. */
export interface EntryView {
  id: string;
  /** First letter of the title in the colored tile; "?" for an untitled Unknown. */
  letter: string;
  /** CSS color for the tile: the main tag's color, or a money-in / transfer color. */
  tileColor: string;
  title: string;
  /** "Travel, SBI via Google Pay", "Refund to Amazon Pay Wallet", "Transfer, SBI to Credit card" */
  sub: string;
  tone: 'spent' | 'in' | 'move';
  /** "Not spending" or "Saved" for transfers. */
  note: string | null;
  /** Spent with only the Unknown tag: show "Add details". */
  unknown: boolean;
  /** Created by (or turned into) a repeat rule. */
  repeats: 'monthly' | 'yearly' | null;
  /** Table "Tag" column: tag name, or Cashback / Refund / Income / Transfer. */
  tagLabel: string;
  tagColor: string;
  /** Text on that pill: fixed dark on tag colors, the theme's ink on theme colors. */
  tagText: string;
  /** Table "Account" column: "SBI via Google Pay" or "SBI → Credit card". */
  accountText: string;
}

export const RECEIVED_LABELS: Record<ReceivedType, string> = {
  salary: 'Salary',
  interest: 'Interest',
  family: 'From family or friends',
  income: 'Other income',
  cashback: 'Cashback',
  refund: 'Refund',
};

export interface DescribeLookups {
  accountsById: ReadonlyMap<string, Account>;
  tagsById: ReadonlyMap<string, Tag>;
  rulesById?: ReadonlyMap<string, RepeatRule>;
}

const accountName = (lookups: DescribeLookups, id: string) =>
  lookups.accountsById.get(id)?.name ?? 'Unknown account';

function firstLetter(text: string): string {
  const first = [...text.trim()][0];
  return first ? first.toUpperCase() : '?';
}

export function describeEntry(entry: Entry, lookups: DescribeLookups): EntryView {
  const rule = entry.repeatRuleId ? lookups.rulesById?.get(entry.repeatRuleId) : undefined;
  const repeats = rule ? rule.frequency : null;
  const repeatSuffix = repeats ? `, ${repeats}` : '';
  const common = {
    id: entry.id,
    repeats,
  };

  if (entry.kind === 'spent') {
    const tag = lookups.tagsById.get(entry.tagIds[0] ?? '');
    const tagName = tag?.name ?? 'Unknown';
    const unknown = !tag || tag.isSystem;
    const title = entry.title || tagName;
    const via = entry.via ? ` via ${entry.via}` : '';
    const account = `${accountName(lookups, entry.accountId)}${via}`;
    return {
      ...common,
      letter: unknown && !entry.title ? '?' : firstLetter(title),
      tileColor: tag?.color ?? 'var(--tag-unknown)',
      title,
      sub: `${tagName}, ${account}${repeatSuffix}`,
      tone: 'spent',
      note: null,
      unknown,
      tagLabel: tagName,
      tagColor: tag?.color ?? 'var(--tag-unknown)',
      tagText: 'var(--on-tag)',
      accountText: account,
    };
  }

  if (entry.kind === 'received') {
    const label = RECEIVED_LABELS[entry.receivedType];
    const name = accountName(lookups, entry.accountId);
    const preposition = entry.receivedType === 'cashback' ? 'on' : 'to';
    const title = entry.title || label;
    const via = entry.via ? ` via ${entry.via}` : '';
    return {
      ...common,
      letter: entry.title ? firstLetter(entry.title) : '+',
      tileColor: 'var(--tile-received)',
      title,
      sub: `${label} ${preposition} ${name}${repeatSuffix}`,
      tone: 'in',
      note: null,
      unknown: false,
      tagLabel: label,
      tagColor: 'var(--money-in-soft)',
      tagText: 'var(--money-in-strong)',
      accountText: `${name}${via}`,
    };
  }

  const from = lookups.accountsById.get(entry.fromAccountId);
  const to = lookups.accountsById.get(entry.toAccountId);
  const saved = Boolean(to?.isSavings) && !from?.isSavings;
  const fromName = accountName(lookups, entry.fromAccountId);
  const toName = accountName(lookups, entry.toAccountId);
  const title = entry.title || 'Transfer';
  return {
    ...common,
    letter: firstLetter(title),
    tileColor: saved ? 'var(--tile-received)' : 'var(--tile-transfer)',
    title,
    sub: `Transfer, ${fromName} to ${toName}${repeatSuffix}`,
    tone: 'move',
    note: saved ? 'Saved' : 'Not spending',
    unknown: false,
    tagLabel: 'Transfer',
    tagColor: 'var(--segmented)',
    tagText: 'var(--ink)',
    accountText: `${fromName} → ${toName}`,
  };
}

/** Newest first: by date, then by when it was created. */
export function newestFirst(a: Entry, b: Entry): number {
  return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
}

/** "11 Nov" */
export function shortDate(date: LocalDate): string {
  return format(parseLocalDate(date), 'd MMM');
}

/** "Today, 11 Nov", "Yesterday, 10 Nov", "Mon, 9 Nov"; adds the year for other years. */
export function dayLabel(date: LocalDate, today: LocalDate = todayLocal()): string {
  const day = parseLocalDate(date);
  if (date === today) return `Today, ${format(day, 'd MMM')}`;
  if (date === toLocalDate(addDays(parseLocalDate(today), -1))) {
    return `Yesterday, ${format(day, 'd MMM')}`;
  }
  return date.slice(0, 4) === today.slice(0, 4)
    ? format(day, 'EEE, d MMM')
    : format(day, 'EEE, d MMM yyyy');
}

/** "Sunday, 8 Nov" for the calendar's day panel. */
export function longDayLabel(date: LocalDate): string {
  return format(parseLocalDate(date), 'EEEE, d MMM');
}

const monthDate = (month: MonthKey) => parseLocalDate(`${month}-01`);

/** "November", or "November 2025" when it isn't this year. */
export function monthTitle(month: MonthKey, today: LocalDate = todayLocal()): string {
  return month.slice(0, 4) === today.slice(0, 4)
    ? format(monthDate(month), 'MMMM')
    : format(monthDate(month), 'MMMM yyyy');
}

/** "November 2026" */
export function monthTitleWithYear(month: MonthKey): string {
  return format(monthDate(month), 'MMMM yyyy');
}

/** "Nov" */
export function monthShort(month: MonthKey): string {
  return format(monthDate(month), 'MMM');
}

/** 1 → "1st", 22 → "22nd" */
export function ordinal(day: number): string {
  const teen = day % 100 >= 11 && day % 100 <= 13;
  const suffix = teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[day % 10];
  return `${day}${suffix ?? 'th'}`;
}
