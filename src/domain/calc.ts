/**
 * Every figure the app shows, computed from stored entries, accounts and
 * repeat rules. Nothing here is stored; screens call these functions so no
 * two screens can disagree.
 *
 * Rules (from the build spec, "Calculation rules"):
 * - Only entries that aren't deleted count.
 * - Transfers never count as spending or income.
 * - Money stays in whole paise. Where a figure needs division, the rounding
 *   is stated next to it.
 *
 * Pure TypeScript: no React, no database.
 */
import type { Account, Entry, LocalDate, Paise, RepeatRule, ReceivedType } from './types';

/** A calendar month, `YYYY-MM`. Also the period key of monthly repeat rules. */
export type MonthKey = string;

/** Id used for the "Other" slice when only the top few shares are shown. */
export const OTHER_ID = '__other__';

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

function parseMonth(month: MonthKey): { year: number; month: number } {
  const match = MONTH_PATTERN.exec(month);
  if (!match) throw new RangeError(`Not a YYYY-MM month: ${month}`);
  return { year: Number(match[1]), month: Number(match[2]) };
}

/** Day of the month of a `YYYY-MM-DD` date, 1–31. */
function dayOf(date: LocalDate): number {
  return Number(date.slice(8, 10));
}

const isLive = (entry: Entry): boolean => !entry.deletedAt;

// ---------------------------------------------------------------------------
// Months and filtering
// ---------------------------------------------------------------------------

/** `2026-11-08` → `2026-11`. */
export function monthOf(date: LocalDate): MonthKey {
  return date.slice(0, 7);
}

/** `shiftMonth('2026-01', -1)` → `2025-12`. */
export function shiftMonth(month: MonthKey, delta: number): MonthKey {
  const { year, month: m } = parseMonth(month);
  const index = year * 12 + (m - 1) + delta;
  const newYear = Math.floor(index / 12);
  const newMonth = index - newYear * 12 + 1;
  return `${String(newYear).padStart(4, '0')}-${String(newMonth).padStart(2, '0')}`;
}

/** 28–31. */
export function daysInMonthKey(month: MonthKey): number {
  const { year, month: m } = parseMonth(month);
  // Day 0 of the next month is the last day of this one.
  return new Date(year, m, 0).getDate();
}

/** Entries that haven't been deleted. */
export function liveEntries(entries: readonly Entry[]): Entry[] {
  return entries.filter(isLive);
}

/** Live entries dated in the given month. */
export function entriesInMonth(entries: readonly Entry[], month: MonthKey): Entry[] {
  parseMonth(month);
  return entries.filter((entry) => isLive(entry) && monthOf(entry.date) === month);
}

/** Live entries on one day. */
export function entriesOnDay(entries: readonly Entry[], date: LocalDate): Entry[] {
  return entries.filter((entry) => isLive(entry) && entry.date === date);
}

// ---------------------------------------------------------------------------
// Totals
// ---------------------------------------------------------------------------

/** Money in that lowers "actually spent". Every other kind is income. */
export const GOT_BACK_TYPES: ReadonlySet<ReceivedType> = new Set<ReceivedType>([
  'cashback',
  'refund',
]);

/** Every kind of money in, in the order screens list them. */
export const RECEIVED_TYPES: readonly ReceivedType[] = [
  'salary',
  'interest',
  'family',
  'income',
  'cashback',
  'refund',
];

const isGotBack = (entry: Entry): boolean =>
  entry.kind === 'received' && GOT_BACK_TYPES.has(entry.receivedType);

export interface Totals {
  /** Sum of spent entries. */
  spentPaise: Paise;
  /** Received entries of type cashback or refund. */
  gotBackPaise: Paise;
  /** Spent − got back. Can go below zero. */
  actuallySpentPaise: Paise;
  /** Salary, interest, money from family or friends, other income. Never subtracted. */
  incomePaise: Paise;
  /** Transfers into savings accounts from other accounts, minus transfers out of them. */
  savedPaise: Paise;
}

function savingsIds(accounts: readonly Account[]): Set<string> {
  return new Set(accounts.filter((account) => account.isSavings).map((account) => account.id));
}

/**
 * +amount when money moves into a savings account from a non-savings one,
 * −amount when it moves out of a savings account to a non-savings one,
 * 0 otherwise (including savings to savings). Unknown ids count as non-savings.
 */
function savedChange(entry: Entry, savings: ReadonlySet<string>): Paise {
  if (entry.kind !== 'transfer') return 0;
  const intoSavings = savings.has(entry.toAccountId);
  const outOfSavings = savings.has(entry.fromAccountId);
  if (intoSavings && !outOfSavings) return entry.amountPaise;
  if (outOfSavings && !intoSavings) return -entry.amountPaise;
  return 0;
}

/**
 * Totals over the entries passed in (the caller picks the month). Deleted
 * entries are skipped here too.
 */
export function totals(entries: readonly Entry[], accounts: readonly Account[]): Totals {
  const savings = savingsIds(accounts);
  let spentPaise = 0;
  let gotBackPaise = 0;
  let incomePaise = 0;
  let savedPaise = 0;

  for (const entry of entries) {
    if (!isLive(entry)) continue;
    switch (entry.kind) {
      case 'spent':
        spentPaise += entry.amountPaise;
        break;
      case 'received':
        if (isGotBack(entry)) gotBackPaise += entry.amountPaise;
        else incomePaise += entry.amountPaise;
        break;
      case 'transfer':
        savedPaise += savedChange(entry, savings);
        break;
    }
  }

  return {
    spentPaise,
    gotBackPaise,
    actuallySpentPaise: spentPaise - gotBackPaise,
    incomePaise,
    savedPaise,
  };
}

/** Money in per kind over the entries passed in, largest first; kinds with nothing are left out. */
export function moneyInByType(
  entries: readonly Entry[],
): Array<{ type: ReceivedType; amountPaise: Paise; count: number }> {
  const byType = new Map<ReceivedType, { amountPaise: Paise; count: number }>();
  for (const entry of entries) {
    if (!isLive(entry) || entry.kind !== 'received') continue;
    const sum = byType.get(entry.receivedType) ?? { amountPaise: 0, count: 0 };
    sum.amountPaise += entry.amountPaise;
    sum.count += 1;
    byType.set(entry.receivedType, sum);
  }
  return [...byType]
    .map(([type, sum]) => ({ type, ...sum }))
    .sort((a, b) => b.amountPaise - a.amountPaise);
}

/** Actually spent (spent − got back) over the given entries. */
function actuallySpent(entries: Iterable<Entry>): Paise {
  let total = 0;
  for (const entry of entries) {
    if (!isLive(entry)) continue;
    if (entry.kind === 'spent') total += entry.amountPaise;
    else if (isGotBack(entry)) total -= entry.amountPaise;
  }
  return total;
}

// ---------------------------------------------------------------------------
// Budget
// ---------------------------------------------------------------------------

export interface BudgetStatus {
  budgetPaise: Paise;
  /** Actually spent ÷ budget, whole percent (Math.round), never below 0. */
  usedPercent: number;
  /** Current month only: today's day ÷ days in month, whole percent (Math.round). */
  monthGonePercent: number | null;
  /** Current month only. */
  dayOfMonth: number | null;
  daysInMonth: number;
  /** Current month only: on pace when budget used ≤ month gone, otherwise ahead of pace. */
  pace: 'on-pace' | 'ahead' | null;
  /** Budget − actually spent. Negative when over budget. */
  leftPaise: Paise;
  /**
   * Current month only: left ÷ days remaining after today, rounded down to
   * whole rupees. 0 when nothing is left; null on the month's last day.
   */
  leftPerDayPaise: Paise | null;
}

/** Budget figures for a month, or null when no budget is set. */
export function budgetStatus(
  actuallySpentPaise: Paise,
  budgetPaise: Paise | null,
  month: MonthKey,
  today: LocalDate,
): BudgetStatus | null {
  if (budgetPaise === null || budgetPaise <= 0) return null;

  const days = daysInMonthKey(month);
  const isCurrent = monthOf(today) === month;
  const usedPercent = Math.max(0, Math.round((actuallySpentPaise * 100) / budgetPaise));
  const leftPaise = budgetPaise - actuallySpentPaise;

  if (!isCurrent) {
    return {
      budgetPaise,
      usedPercent,
      monthGonePercent: null,
      dayOfMonth: null,
      daysInMonth: days,
      pace: null,
      leftPaise,
      leftPerDayPaise: null,
    };
  }

  const day = dayOf(today);
  const monthGonePercent = Math.round((day * 100) / days);
  const remainingDays = days - day;
  let leftPerDayPaise: Paise | null;
  if (remainingDays <= 0) leftPerDayPaise = null;
  else if (leftPaise <= 0) leftPerDayPaise = 0;
  else leftPerDayPaise = Math.floor(leftPaise / (remainingDays * 100)) * 100;

  return {
    budgetPaise,
    usedPercent,
    monthGonePercent,
    dayOfMonth: day,
    daysInMonth: days,
    pace: usedPercent <= monthGonePercent ? 'on-pace' : 'ahead',
    leftPaise,
    leftPerDayPaise,
  };
}

// ---------------------------------------------------------------------------
// Compared with last month
// ---------------------------------------------------------------------------

export interface Comparison {
  /** Actually spent this month (days 1 to today for the current month). */
  currentPaise: Paise;
  /** Actually spent last month over the compared days. */
  previousPaise: Paise;
  /** current − previous. Negative means less than last month. */
  differencePaise: Paise;
  /** |difference| ÷ previous, whole percent (Math.round). Null when previous is 0. */
  percent: number | null;
  /**
   * Current month only: the last day of the previous month that's compared,
   * min(today's day, last month's length). This month always runs from day 1
   * to today. Null for past and future months, which compare whole months.
   *
   * On 31 Mar: 1–31 Mar against 1–28 Feb (all of February), throughDay 28.
   */
  throughDay: number | null;
  previousMonth: MonthKey;
}

export function compareWithPreviousMonth(
  entries: readonly Entry[],
  _accounts: readonly Account[],
  month: MonthKey,
  today: LocalDate,
): Comparison {
  const previousMonth = shiftMonth(month, -1);
  const current = entriesInMonth(entries, month);
  const previous = entriesInMonth(entries, previousMonth);

  let currentPaise: Paise;
  let previousPaise: Paise;
  let throughDay: number | null = null;

  if (monthOf(today) === month) {
    const day = dayOf(today);
    throughDay = Math.min(day, daysInMonthKey(previousMonth));
    const cap = throughDay;
    currentPaise = actuallySpent(current.filter((entry) => dayOf(entry.date) <= day));
    previousPaise = actuallySpent(previous.filter((entry) => dayOf(entry.date) <= cap));
  } else {
    currentPaise = actuallySpent(current);
    previousPaise = actuallySpent(previous);
  }

  const differencePaise = currentPaise - previousPaise;
  const percent =
    previousPaise === 0 ? null : Math.round((Math.abs(differencePaise) * 100) / previousPaise);

  return { currentPaise, previousPaise, differencePaise, percent, throughDay, previousMonth };
}

// ---------------------------------------------------------------------------
// By tag, by account
// ---------------------------------------------------------------------------

export interface Share {
  id: string;
  amountPaise: Paise;
}

function sortShares(totalsById: Map<string, Paise>): Share[] {
  return [...totalsById]
    .map(([id, amountPaise]) => ({ id, amountPaise }))
    .sort((a, b) => b.amountPaise - a.amountPaise || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * Spent entries grouped by their main (first) tag, largest first, so the
 * totals add up to Spent. An entry with no tag counts as `unknown`.
 */
export function spentByTag(entries: readonly Entry[]): Share[] {
  const byId = new Map<string, Paise>();
  for (const entry of entries) {
    if (!isLive(entry) || entry.kind !== 'spent') continue;
    const tagId = entry.tagIds[0] ?? 'unknown';
    byId.set(tagId, (byId.get(tagId) ?? 0) + entry.amountPaise);
  }
  return sortShares(byId);
}

/** Spent entries grouped by account, largest first; adds up to Spent. */
export function spentByAccount(entries: readonly Entry[]): Share[] {
  const byId = new Map<string, Paise>();
  for (const entry of entries) {
    if (!isLive(entry) || entry.kind !== 'spent') continue;
    byId.set(entry.accountId, (byId.get(entry.accountId) ?? 0) + entry.amountPaise);
  }
  return sortShares(byId);
}

/** The first `top` shares, then everything else summed as one OTHER_ID share. */
export function topWithOther(shares: readonly Share[], top = 5): Share[] {
  if (shares.length <= top) return shares.map((share) => ({ ...share }));
  const rest = shares.slice(top).reduce((sum, share) => sum + share.amountPaise, 0);
  return [
    ...shares.slice(0, top).map((share) => ({ ...share })),
    { id: OTHER_ID, amountPaise: rest },
  ];
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

export interface DayTotal {
  spentPaise: Paise;
  /** Cashback and refunds. */
  gotBackPaise: Paise;
  /** Every live entry that day, transfers and income included. */
  entryCount: number;
}

/** Totals for each day of the month that has at least one live entry, in date order. */
export function dayTotals(entries: readonly Entry[], month: MonthKey): Map<LocalDate, DayTotal> {
  const byDay = new Map<LocalDate, DayTotal>();
  const sorted = entriesInMonth(entries, month).sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  );
  for (const entry of sorted) {
    const day = byDay.get(entry.date) ?? { spentPaise: 0, gotBackPaise: 0, entryCount: 0 };
    day.entryCount += 1;
    if (entry.kind === 'spent') day.spentPaise += entry.amountPaise;
    if (isGotBack(entry)) day.gotBackPaise += entry.amountPaise;
    byDay.set(entry.date, day);
  }
  return byDay;
}

/**
 * Past days (before today) in the current month with no live entries of any
 * kind. Other months have no missed days.
 */
export function missedDays(
  entries: readonly Entry[],
  month: MonthKey,
  today: LocalDate,
): LocalDate[] {
  if (monthOf(today) !== month) return [];
  const logged = new Set(entriesInMonth(entries, month).map((entry) => entry.date));
  const missed: LocalDate[] = [];
  for (let day = 1; day < dayOf(today); day++) {
    const date = `${month}-${String(day).padStart(2, '0')}`;
    if (!logged.has(date)) missed.push(date);
  }
  return missed;
}

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

/**
 * What a day's spending is compared with for its calendar color: the daily
 * budget (budget ÷ days in month, Math.round), or with no budget the median
 * spent of the month's days that have spending (Math.round for an even
 * count). Null when there's neither.
 */
export function dailyReferencePaise(
  entries: readonly Entry[],
  month: MonthKey,
  budgetPaise: Paise | null,
): Paise | null {
  if (budgetPaise !== null && budgetPaise > 0) {
    return Math.round(budgetPaise / daysInMonthKey(month));
  }
  const spentDays = [...dayTotals(entries, month).values()]
    .map((day) => day.spentPaise)
    .filter((spent) => spent > 0)
    .sort((a, b) => a - b);
  if (spentDays.length === 0) return null;
  const middle = Math.floor(spentDays.length / 2);
  if (spentDays.length % 2 === 1) return spentDays[middle] ?? null;
  const low = spentDays[middle - 1] ?? 0;
  const high = spentDays[middle] ?? 0;
  return Math.round((low + high) / 2);
}

/**
 * Calendar color step: 0 for no spending; then under 0.3×, under 1×, under
 * 2×, and 2× or more of the reference. With no reference, any spending is 2.
 */
export function heatLevel(spentPaise: Paise, referencePaise: Paise | null): HeatLevel {
  if (spentPaise <= 0) return 0;
  if (referencePaise === null || referencePaise <= 0) return 2;
  // Integer comparisons: spent < 0.3 × ref  ⇔  10 × spent < 3 × ref.
  if (spentPaise * 10 < referencePaise * 3) return 1;
  if (spentPaise < referencePaise) return 2;
  if (spentPaise < referencePaise * 2) return 3;
  return 4;
}

// ---------------------------------------------------------------------------
// Insights
// ---------------------------------------------------------------------------

export interface MonthBar {
  month: MonthKey;
  actuallySpentPaise: Paise;
}

/** Actually spent for `count` months ending with `month`, oldest first. */
export function lastMonths(
  entries: readonly Entry[],
  _accounts: readonly Account[],
  month: MonthKey,
  count = 6,
): MonthBar[] {
  const months: MonthKey[] = [];
  for (let back = count - 1; back >= 0; back--) months.push(shiftMonth(month, -back));
  const wanted = new Set(months);

  const byMonth = new Map<MonthKey, Entry[]>();
  for (const entry of entries) {
    const key = monthOf(entry.date);
    if (!wanted.has(key)) continue;
    const list = byMonth.get(key);
    if (list) list.push(entry);
    else byMonth.set(key, [entry]);
  }

  return months.map((key) => ({
    month: key,
    actuallySpentPaise: actuallySpent(byMonth.get(key) ?? []),
  }));
}

/**
 * Monthly cost of subscriptions: active spending rules (not paused, started,
 * not ended) at their monthly amount plus yearly ones ÷ 12. Rounded to the
 * nearest whole rupee, so the result is a multiple of 100 paise.
 */
export function subscriptionsPerMonthPaise(rules: readonly RepeatRule[], today: LocalDate): Paise {
  // Work in twelfths to stay in whole numbers until the final rounding.
  let twelfths = 0;
  for (const rule of rules) {
    if (rule.paused || rule.template.kind !== 'spent') continue;
    if (rule.startDate > today) continue;
    if (rule.endDate !== null && rule.endDate < today) continue;
    twelfths +=
      rule.frequency === 'monthly' ? rule.template.amountPaise * 12 : rule.template.amountPaise;
  }
  return Math.round(twelfths / 1200) * 100;
}

export interface AccountMonth {
  /** Spent from this account. */
  spentPaise: Paise;
  /** Received into this account (cashback, refunds, income). */
  receivedPaise: Paise;
  /** Transfers into this account. */
  movedInPaise: Paise;
  /** Transfers out of this account. */
  movedOutPaise: Paise;
  /** Savings accounts only: the same rule as Totals.savedPaise, for this account. */
  savedPaise: Paise;
}

/** This month's figures for every account passed in (zeros when unused). */
export function accountMonthFigures(
  entries: readonly Entry[],
  accounts: readonly Account[],
  month: MonthKey,
): Map<string, AccountMonth> {
  const savings = savingsIds(accounts);
  const figures = new Map<string, AccountMonth>();
  for (const account of accounts) {
    figures.set(account.id, {
      spentPaise: 0,
      receivedPaise: 0,
      movedInPaise: 0,
      movedOutPaise: 0,
      savedPaise: 0,
    });
  }

  for (const entry of entriesInMonth(entries, month)) {
    switch (entry.kind) {
      case 'spent': {
        const account = figures.get(entry.accountId);
        if (account) account.spentPaise += entry.amountPaise;
        break;
      }
      case 'received': {
        const account = figures.get(entry.accountId);
        if (account) account.receivedPaise += entry.amountPaise;
        break;
      }
      case 'transfer': {
        const from = figures.get(entry.fromAccountId);
        const to = figures.get(entry.toAccountId);
        if (from) from.movedOutPaise += entry.amountPaise;
        if (to) to.movedInPaise += entry.amountPaise;
        const change = savedChange(entry, savings);
        if (change > 0 && to) to.savedPaise += change;
        if (change < 0 && from) from.savedPaise += change;
        break;
      }
    }
  }

  return figures;
}
