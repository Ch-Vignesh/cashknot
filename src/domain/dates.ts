import { format, getDaysInMonth, isValid, parse } from 'date-fns';
import type { LocalDate } from './types';

/**
 * Dates are stored as local calendar dates (`YYYY-MM-DD`), not UTC timestamps.
 * Otherwise an entry made at 11 pm can land on the wrong day.
 */

const LOCAL_DATE_FORMAT = 'yyyy-MM-dd';
const LOCAL_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** The local calendar date of a moment, using the device's time zone. */
export function toLocalDate(moment: Date): LocalDate {
  return format(moment, LOCAL_DATE_FORMAT);
}

/** Today's local calendar date. */
export function todayLocal(now: Date = new Date()): LocalDate {
  return toLocalDate(now);
}

/** True for a real calendar date written as `YYYY-MM-DD`. */
export function isLocalDate(value: string): value is LocalDate {
  if (!LOCAL_DATE_PATTERN.test(value)) return false;
  const parsed = parse(value, LOCAL_DATE_FORMAT, new Date(0));
  return isValid(parsed) && toLocalDate(parsed) === value;
}

/** Local midnight on the given date. */
export function parseLocalDate(value: LocalDate): Date {
  if (!isLocalDate(value)) throw new RangeError(`Not a YYYY-MM-DD date: ${value}`);
  return parse(value, LOCAL_DATE_FORMAT, new Date(0));
}

/** `2026-11-08` → `2026-11`. Also the period key for monthly repeat rules. */
export function monthKey(value: LocalDate): string {
  return value.slice(0, 7);
}

/** Number of days in the month that contains the given date. */
export function daysInMonth(value: LocalDate): number {
  return getDaysInMonth(parseLocalDate(value));
}
