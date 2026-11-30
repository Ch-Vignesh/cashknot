import { addDays } from 'date-fns';
import { daysInMonth, parseLocalDate, toLocalDate } from './dates';
import type {
  Entry,
  EntryTemplate,
  IsoTimestamp,
  LocalDate,
  RepeatFrequency,
  RepeatRule,
} from './types';

/**
 * The repeat engine: monthly and yearly rules that create real entries, once
 * per period, so a subscription or savings transfer behaves exactly like an
 * entry the user typed.
 *
 * - A period is a month (`2026-11`) for monthly rules and a year (`2026`) for
 *   yearly ones. Each rule creates at most one entry per period, matched by
 *   `repeatRuleId` + `periodKey`. Deleted entries still count, so deleting one
 *   month's Netflix doesn't bring it back.
 * - Day 31 falls on the month's last day when the month is shorter; a yearly
 *   rule on 29 Feb falls on 28 Feb in non-leap years.
 * - Future occurrences are never stored. The calendar and Coming up show them
 *   as projections.
 *
 * Pure functions on local `YYYY-MM-DD` dates: no React, no database, no UTC.
 */

/** One scheduled date of a rule, and the period it belongs to. */
export interface Occurrence {
  date: LocalDate;
  periodKey: string;
}

/** An occurrence that hasn't happened yet, shown but never stored. */
export interface Projection extends Occurrence {
  rule: RepeatRule;
}

/** Where new entries get their id and timestamps, so tests can fix both. */
export interface NewIds {
  newId: () => string;
  now: IsoTimestamp;
}

const pad = (value: number, width = 2) => String(value).padStart(width, '0');

function ymd(year: number, month: number, day: number): LocalDate {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

function yearOf(date: LocalDate): number {
  return Number(date.slice(0, 4));
}

function monthOf(date: LocalDate): number {
  return Number(date.slice(5, 7));
}

function plusDays(date: LocalDate, days: number): LocalDate {
  return toLocalDate(addDays(parseLocalDate(date), days));
}

const later = (a: LocalDate, b: LocalDate) => (a > b ? a : b);
const earlier = (a: LocalDate, b: LocalDate) => (a < b ? a : b);

/**
 * The month a yearly rule falls in. Yearly rules always carry one; if an old
 * record lacks it, the start date's month is the sensible fallback.
 */
function yearlyMonth(rule: RepeatRule): number {
  return rule.month ?? monthOf(rule.startDate);
}

/** 'YYYY-MM' for monthly rules, 'YYYY' for yearly. */
export function periodKeyOf(rule: RepeatRule, date: LocalDate): string {
  return rule.frequency === 'monthly' ? date.slice(0, 7) : date.slice(0, 4);
}

/**
 * The rule's date inside a period, with the day clamped to the month's length
 * (31 → 30, 29 Feb → 28 Feb in non-leap years).
 */
export function occurrenceIn(rule: RepeatRule, periodKey: string): LocalDate {
  let year: number;
  let month: number;
  if (rule.frequency === 'monthly') {
    if (!/^\d{4}-\d{2}$/.test(periodKey)) {
      throw new RangeError(`Not a monthly period key: ${periodKey}`);
    }
    year = Number(periodKey.slice(0, 4));
    month = Number(periodKey.slice(5, 7));
  } else {
    if (!/^\d{4}$/.test(periodKey)) {
      throw new RangeError(`Not a yearly period key: ${periodKey}`);
    }
    year = Number(periodKey);
    month = yearlyMonth(rule);
  }
  const lastDay = daysInMonth(ymd(year, month, 1));
  return ymd(year, month, Math.min(rule.dayOfMonth, lastDay));
}

/** Every period key from the period containing `from` to the one containing `to`. */
function periodKeysBetween(rule: RepeatRule, from: LocalDate, to: LocalDate): string[] {
  const keys: string[] = [];
  if (rule.frequency === 'yearly') {
    for (let year = yearOf(from); year <= yearOf(to); year++) keys.push(pad(year, 4));
    return keys;
  }
  let year = yearOf(from);
  let month = monthOf(from);
  const endYear = yearOf(to);
  const endMonth = monthOf(to);
  while (year < endYear || (year === endYear && month <= endMonth)) {
    keys.push(`${pad(year, 4)}-${pad(month)}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return keys;
}

/**
 * Occurrences with from <= date <= to that also respect the rule's startDate
 * and endDate (both inclusive). Ignores `paused`. Ascending.
 */
export function occurrencesBetween(rule: RepeatRule, from: LocalDate, to: LocalDate): Occurrence[] {
  const lower = later(from, rule.startDate);
  const upper = rule.endDate === null ? to : earlier(to, rule.endDate);
  if (lower > upper) return [];

  const occurrences: Occurrence[] = [];
  for (const periodKey of periodKeysBetween(rule, lower, upper)) {
    const date = occurrenceIn(rule, periodKey);
    if (date >= lower && date <= upper) occurrences.push({ date, periodKey });
  }
  return occurrences;
}

/** Not paused, already started, and not ended before `on`. */
export function isRuleActive(rule: RepeatRule, on: LocalDate): boolean {
  return !rule.paused && rule.startDate <= on && (rule.endDate === null || rule.endDate >= on);
}

/** `ruleId|periodKey` for every entry a rule created, deleted ones included. */
function existingPeriods(entries: readonly Entry[]): Set<string> {
  const keys = new Set<string>();
  for (const entry of entries) {
    if (entry.repeatRuleId !== null && entry.periodKey !== null) {
      keys.add(`${entry.repeatRuleId}|${entry.periodKey}`);
    }
  }
  return keys;
}

function byDateThenRule(
  a: { date: LocalDate; ruleId: string },
  b: { date: LocalDate; ruleId: string },
): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.ruleId !== b.ruleId) return a.ruleId < b.ruleId ? -1 : 1;
  return 0;
}

/** A fresh copy of a template, so entries never share a tagIds array with their rule. */
function copyTemplate(template: EntryTemplate): EntryTemplate {
  return template.kind === 'spent'
    ? { ...template, tagIds: [...template.tagIds] }
    : { ...template };
}

/** Build the stored entry for an occurrence from the rule's template. */
export function entryFromRule(rule: RepeatRule, occurrence: Occurrence, ids: NewIds): Entry {
  return {
    ...copyTemplate(rule.template),
    id: ids.newId(),
    date: occurrence.date,
    repeatRuleId: rule.id,
    periodKey: occurrence.periodKey,
    createdAt: ids.now,
    updatedAt: ids.now,
    deletedAt: null,
  };
}

/**
 * Entries to create now. For every rule that isn't paused, every occurrence
 * from its start date up to and including today that has no entry yet with
 * the same repeatRuleId and periodKey. Deleted entries count as existing.
 * After a long gap this returns every missed entry. Ascending by date.
 *
 * Run it on app start, when the tab comes back into focus, and at midnight.
 * Running it again after saving the result creates nothing.
 *
 * Note: a paused rule that's resumed back-fills the periods it skipped, because
 * a rule doesn't record when it was paused.
 */
export function dueEntries(
  rules: readonly RepeatRule[],
  entries: readonly Entry[],
  today: LocalDate,
  ids: NewIds,
): Entry[] {
  const existing = existingPeriods(entries);
  const due: Array<{ date: LocalDate; ruleId: string; rule: RepeatRule; occurrence: Occurrence }> =
    [];
  for (const rule of rules) {
    if (rule.paused) continue;
    for (const occurrence of occurrencesBetween(rule, rule.startDate, today)) {
      const key = `${rule.id}|${occurrence.periodKey}`;
      if (existing.has(key)) continue;
      existing.add(key);
      due.push({ date: occurrence.date, ruleId: rule.id, rule, occurrence });
    }
  }
  return due
    .sort(byDateThenRule)
    .map(({ rule, occurrence }) => entryFromRule(rule, occurrence, ids));
}

/**
 * Occurrences of rules that aren't paused, with from <= date <= to, that
 * don't have an entry yet. They're shown on the calendar and in Coming up,
 * never stored. Sorted by date, then rule id.
 */
export function projectedOccurrences(
  rules: readonly RepeatRule[],
  entries: readonly Entry[],
  from: LocalDate,
  to: LocalDate,
): Projection[] {
  const existing = existingPeriods(entries);
  const projections: Projection[] = [];
  for (const rule of rules) {
    if (rule.paused) continue;
    for (const occurrence of occurrencesBetween(rule, from, to)) {
      if (!existing.has(`${rule.id}|${occurrence.periodKey}`)) {
        projections.push({ ...occurrence, rule });
      }
    }
  }
  return projections.sort((a, b) =>
    byDateThenRule({ date: a.date, ruleId: a.rule.id }, { date: b.date, ruleId: b.rule.id }),
  );
}

/** "Coming up": projections from the day after today through today + `days` (30 by default). */
export function upcomingOccurrences(
  rules: readonly RepeatRule[],
  entries: readonly Entry[],
  today: LocalDate,
  days = 30,
): Projection[] {
  return projectedOccurrences(rules, entries, plusDays(today, 1), plusDays(today, days));
}

/**
 * The first occurrence strictly after `after` (and not before the start
 * date), or null when the rule has ended by then. Ignores `paused`.
 */
export function nextOccurrence(rule: RepeatRule, after: LocalDate): LocalDate | null {
  const from = later(plusDays(after, 1), rule.startDate);
  if (rule.endDate !== null && from > rule.endDate) return null;
  // The period containing `from` or the next one always holds an occurrence on
  // or after `from`; look one period further to be safe.
  const horizon = plusDays(from, rule.frequency === 'monthly' ? 62 : 732);
  const [first] = occurrencesBetween(rule, from, horizon);
  return first?.date ?? null;
}

/** The repeatable part of an entry: everything except identity, date and bookkeeping. */
function templateOf(entry: Entry): EntryTemplate {
  switch (entry.kind) {
    case 'spent':
      return {
        kind: 'spent',
        amountPaise: entry.amountPaise,
        title: entry.title,
        accountId: entry.accountId,
        via: entry.via,
        tagIds: [...entry.tagIds],
      };
    case 'received':
      return {
        kind: 'received',
        amountPaise: entry.amountPaise,
        title: entry.title,
        receivedType: entry.receivedType,
        accountId: entry.accountId,
        via: entry.via,
      };
    case 'transfer':
      return {
        kind: 'transfer',
        amountPaise: entry.amountPaise,
        title: entry.title,
        fromAccountId: entry.fromAccountId,
        toAccountId: entry.toAccountId,
      };
  }
}

/**
 * Turn a just-saved entry into a repeat rule, as when Repeat is set to
 * Monthly or Yearly on the Add screen. The rule's day (and month, for yearly
 * rules) comes from the entry's date, and it starts on that date. Returns the
 * rule and the entry linked to it, so the engine treats the entry as this
 * period's occurrence and doesn't create a second one.
 */
export function ruleFromEntry(
  entry: Entry,
  frequency: RepeatFrequency,
  ruleId: string,
): { rule: RepeatRule; entry: Entry } {
  const rule: RepeatRule = {
    id: ruleId,
    template: templateOf(entry),
    frequency,
    dayOfMonth: Number(entry.date.slice(8, 10)),
    month: frequency === 'yearly' ? monthOf(entry.date) : null,
    startDate: entry.date,
    endDate: null,
    paused: false,
  };
  return {
    rule,
    entry: { ...entry, repeatRuleId: ruleId, periodKey: periodKeyOf(rule, entry.date) },
  };
}

/**
 * Edit a rule. Changes apply to future entries only: entries the rule already
 * created are separate records and are left exactly as they are. (To change
 * one generated entry, edit that entry.) A period that already has an entry
 * keeps it, even if the new day would fall elsewhere in that period.
 */
export function updateRule(
  rule: RepeatRule,
  changes: Partial<Pick<RepeatRule, 'template' | 'dayOfMonth' | 'month' | 'endDate' | 'paused'>>,
): RepeatRule {
  const next: RepeatRule = { ...rule, ...changes };
  if (changes.template) next.template = copyTemplate(changes.template);
  // Only yearly rules have a month; keep the old one if the edit cleared it.
  next.month = next.frequency === 'yearly' ? (changes.month ?? rule.month) : null;
  return next;
}

/**
 * Stop a rule: it ends today and creates nothing after today. Entries it
 * already created stay. A rule that hasn't started yet ends on its start date
 * instead, so the end date is never before the start date (the database
 * requires that).
 */
export function stopRule(rule: RepeatRule, today: LocalDate): RepeatRule {
  return { ...rule, endDate: later(today, rule.startDate) };
}
