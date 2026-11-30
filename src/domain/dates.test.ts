import { describe, expect, it } from 'vitest';
import {
  daysInMonth,
  isLocalDate,
  monthKey,
  parseLocalDate,
  toLocalDate,
  todayLocal,
} from './dates';

describe('toLocalDate', () => {
  // Tests run in Asia/Kolkata (UTC+5:30), set in vite.config.ts.
  it('keeps an 11:30 pm entry on the same local day', () => {
    expect(toLocalDate(new Date(2026, 10, 11, 23, 30))).toBe('2026-11-11');
  });

  it('keeps a 12:30 am entry on the same local day, unlike toISOString', () => {
    const justAfterMidnight = new Date(2026, 10, 11, 0, 30);
    expect(toLocalDate(justAfterMidnight)).toBe('2026-11-11');
    expect(justAfterMidnight.toISOString().slice(0, 10)).toBe('2026-11-10');
  });

  it('gives today for the current moment', () => {
    expect(todayLocal(new Date(2026, 10, 11, 9, 0))).toBe('2026-11-11');
  });
});

describe('isLocalDate', () => {
  it.each(['2026-11-11', '2028-02-29', '2026-12-31'])('accepts %s', (value) => {
    expect(isLocalDate(value)).toBe(true);
  });

  it.each(['2026-11-31', '2027-02-29', '2026-13-01', '2026-1-1', '11/11/2026', ''])(
    'rejects %j',
    (value) => {
      expect(isLocalDate(value)).toBe(false);
    },
  );
});

describe('parseLocalDate', () => {
  it('returns local midnight', () => {
    const date = parseLocalDate('2026-11-08');
    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()]).toEqual([
      2026, 10, 8, 0,
    ]);
  });

  it('throws on an invalid date', () => {
    expect(() => parseLocalDate('2026-02-30')).toThrow(RangeError);
  });
});

describe('monthKey and daysInMonth', () => {
  it('gives the month key', () => {
    expect(monthKey('2026-11-08')).toBe('2026-11');
  });

  it.each([
    ['2026-11-11', 30],
    ['2026-10-01', 31],
    ['2026-02-10', 28],
    ['2028-02-10', 29],
  ])('%s has %i days in its month', (value, days) => {
    expect(daysInMonth(value)).toBe(days);
  });
});
