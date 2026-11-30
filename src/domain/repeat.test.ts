import { describe, expect, it } from 'vitest';
import {
  dueEntries,
  entryFromRule,
  isRuleActive,
  nextOccurrence,
  occurrenceIn,
  occurrencesBetween,
  periodKeyOf,
  projectedOccurrences,
  ruleFromEntry,
  stopRule,
  updateRule,
  upcomingOccurrences,
  type NewIds,
} from './repeat';
import type { Entry, RepeatRule, SpentEntry } from './types';

const NOW = '2026-11-11T03:30:00.000Z';

/** Ids e1, e2… and a fixed timestamp, so results are easy to compare. */
function fixedIds(): NewIds {
  let n = 0;
  return { newId: () => `e${++n}`, now: NOW };
}

function netflix(overrides: Partial<RepeatRule> = {}): RepeatRule {
  return {
    id: 'netflix',
    template: {
      kind: 'spent',
      amountPaise: 19900,
      title: 'Netflix',
      accountId: 'credit-card',
      via: null,
      tagIds: ['subscriptions'],
    },
    frequency: 'monthly',
    dayOfMonth: 14,
    month: null,
    startDate: '2026-01-14',
    endDate: null,
    paused: false,
    ...overrides,
  };
}

function prime(overrides: Partial<RepeatRule> = {}): RepeatRule {
  return {
    id: 'prime',
    template: {
      kind: 'spent',
      amountPaise: 149900,
      title: 'Amazon Prime',
      accountId: 'credit-card',
      via: null,
      tagIds: ['subscriptions'],
    },
    frequency: 'yearly',
    dayOfMonth: 22,
    month: 11,
    startDate: '2025-11-22',
    endDate: null,
    paused: false,
    ...overrides,
  };
}

function savings(overrides: Partial<RepeatRule> = {}): RepeatRule {
  return {
    id: 'savings',
    template: {
      kind: 'transfer',
      amountPaise: 500000,
      title: 'Monthly savings',
      fromAccountId: 'sbi',
      toAccountId: 'federal',
    },
    frequency: 'monthly',
    dayOfMonth: 1,
    month: null,
    startDate: '2026-01-01',
    endDate: null,
    paused: false,
    ...overrides,
  };
}

function salary(overrides: Partial<RepeatRule> = {}): RepeatRule {
  return {
    id: 'salary',
    template: {
      kind: 'received',
      amountPaise: 8500000,
      title: 'Salary',
      receivedType: 'income',
      accountId: 'sbi',
      via: null,
    },
    frequency: 'monthly',
    dayOfMonth: 31,
    month: null,
    startDate: '2026-01-31',
    endDate: null,
    paused: false,
    ...overrides,
  };
}

/** Entries the rule already created for the given periods. */
function existing(rule: RepeatRule, periodKeys: string[], deletedAt: string | null = null) {
  const ids = fixedIds();
  return periodKeys.map((periodKey) => ({
    ...entryFromRule(rule, { periodKey, date: occurrenceIn(rule, periodKey) }, ids),
    id: `${rule.id}-${periodKey}`,
    deletedAt,
  }));
}

const datesOf = (entries: Entry[]) => entries.map((e) => e.date);

describe('periodKeyOf', () => {
  it('uses the month for monthly rules and the year for yearly ones', () => {
    expect(periodKeyOf(netflix(), '2026-11-14')).toBe('2026-11');
    expect(periodKeyOf(prime(), '2026-11-22')).toBe('2026');
  });
});

describe('occurrenceIn', () => {
  const day31 = netflix({ dayOfMonth: 31, startDate: '2026-01-31' });

  it('puts day 31 on the 30th in a 30-day month', () => {
    expect(occurrenceIn(day31, '2026-11')).toBe('2026-11-30');
    expect(occurrenceIn(day31, '2026-12')).toBe('2026-12-31');
  });

  it('puts day 31 on 28 Feb, or 29 Feb in a leap year', () => {
    expect(occurrenceIn(day31, '2027-02')).toBe('2027-02-28');
    expect(occurrenceIn(day31, '2028-02')).toBe('2028-02-29');
  });

  it('puts a yearly rule on 29 Feb on 28 Feb in non-leap years', () => {
    const leapDay = prime({ dayOfMonth: 29, month: 2, startDate: '2028-02-29' });
    expect(occurrenceIn(leapDay, '2028')).toBe('2028-02-29');
    expect(occurrenceIn(leapDay, '2029')).toBe('2029-02-28');
    expect(occurrenceIn(leapDay, '2032')).toBe('2032-02-29');
  });

  it('refuses a period key of the wrong shape', () => {
    expect(() => occurrenceIn(netflix(), '2026')).toThrow(RangeError);
    expect(() => occurrenceIn(prime(), '2026-11')).toThrow(RangeError);
  });
});

describe('occurrencesBetween', () => {
  it('lists each month once, clamping short months', () => {
    const day31 = netflix({ dayOfMonth: 31, startDate: '2026-01-31' });
    expect(occurrencesBetween(day31, '2026-10-01', '2027-03-31')).toEqual([
      { date: '2026-10-31', periodKey: '2026-10' },
      { date: '2026-11-30', periodKey: '2026-11' },
      { date: '2026-12-31', periodKey: '2026-12' },
      { date: '2027-01-31', periodKey: '2027-01' },
      { date: '2027-02-28', periodKey: '2027-02' },
      { date: '2027-03-31', periodKey: '2027-03' },
    ]);
  });

  it('respects the start and end dates, both inclusive', () => {
    const rule = netflix({ startDate: '2026-09-14', endDate: '2026-11-14' });
    expect(occurrencesBetween(rule, '2026-01-01', '2026-12-31').map((o) => o.date)).toEqual([
      '2026-09-14',
      '2026-10-14',
      '2026-11-14',
    ]);
  });

  it('skips the first month when the day comes before the start date', () => {
    const rule = netflix({ dayOfMonth: 5, startDate: '2026-11-11' });
    expect(occurrencesBetween(rule, '2026-11-01', '2027-01-31').map((o) => o.date)).toEqual([
      '2026-12-05',
      '2027-01-05',
    ]);
  });

  it('lists yearly occurrences by year', () => {
    expect(occurrencesBetween(prime(), '2025-01-01', '2027-12-31')).toEqual([
      { date: '2025-11-22', periodKey: '2025' },
      { date: '2026-11-22', periodKey: '2026' },
      { date: '2027-11-22', periodKey: '2027' },
    ]);
  });

  it('returns nothing when the range is outside the rule', () => {
    expect(occurrencesBetween(netflix(), '2025-01-01', '2025-12-31')).toEqual([]);
    expect(occurrencesBetween(netflix(), '2026-11-15', '2026-12-13')).toEqual([]);
  });
});

describe('isRuleActive', () => {
  it('is active from the start date until the end date', () => {
    const rule = netflix({ startDate: '2026-11-14', endDate: '2027-01-31' });
    expect(isRuleActive(rule, '2026-11-13')).toBe(false);
    expect(isRuleActive(rule, '2026-11-14')).toBe(true);
    expect(isRuleActive(rule, '2027-01-31')).toBe(true);
    expect(isRuleActive(rule, '2027-02-01')).toBe(false);
  });

  it('is never active while paused', () => {
    expect(isRuleActive(netflix({ paused: true }), '2026-11-11')).toBe(false);
  });
});

describe('dueEntries', () => {
  it('creates every missed entry after a long gap', () => {
    const rule = netflix({ startDate: '2026-08-14' });
    const due = dueEntries([rule], existing(rule, ['2026-08']), '2026-11-20', fixedIds());
    expect(due.map((e) => [e.date, e.periodKey])).toEqual([
      ['2026-09-14', '2026-09'],
      ['2026-10-14', '2026-10'],
      ['2026-11-14', '2026-11'],
    ]);
  });

  it('back-fills a rule that starts in the past, up to and including today', () => {
    const rule = savings({ startDate: '2026-09-01' });
    expect(datesOf(dueEntries([rule], [], '2026-11-11', fixedIds()))).toEqual([
      '2026-09-01',
      '2026-10-01',
      '2026-11-01',
    ]);
    // Today's occurrence is due today, not tomorrow.
    expect(datesOf(dueEntries([rule], [], '2026-11-01', fixedIds()))).toEqual([
      '2026-09-01',
      '2026-10-01',
      '2026-11-01',
    ]);
  });

  it("creates today's entry for a rule that starts today", () => {
    const rule = netflix({ dayOfMonth: 11, startDate: '2026-11-11' });
    expect(datesOf(dueEntries([rule], [], '2026-11-11', fixedIds()))).toEqual(['2026-11-11']);
  });

  it('creates nothing for a rule that starts in the future', () => {
    const rule = netflix({ dayOfMonth: 1, startDate: '2026-12-01' });
    expect(dueEntries([rule], [], '2026-11-11', fixedIds())).toEqual([]);
  });

  it('first creates a mid-month-start rule in the following month', () => {
    const rule = netflix({ dayOfMonth: 5, startDate: '2026-11-11' });
    expect(dueEntries([rule], [], '2026-11-30', fixedIds())).toEqual([]);
    expect(datesOf(dueEntries([rule], [], '2026-12-05', fixedIds()))).toEqual(['2026-12-05']);
  });

  it('creates nothing for a paused rule', () => {
    expect(dueEntries([netflix({ paused: true })], [], '2026-11-20', fixedIds())).toEqual([]);
  });

  it('stops creating after a rule is stopped, keeping past entries', () => {
    const rule = netflix({ startDate: '2026-08-14' });
    const past = existing(rule, ['2026-08', '2026-09', '2026-10']);
    const stopped = stopRule(rule, '2026-10-20');

    expect(stopped.endDate).toBe('2026-10-20');
    expect(dueEntries([stopped], past, '2027-02-20', fixedIds())).toEqual([]);
    expect(isRuleActive(stopped, '2026-11-14')).toBe(false);
    // Stopping changes only the rule, never the entries it made.
    expect(past.map((e) => e.periodKey)).toEqual(['2026-08', '2026-09', '2026-10']);
  });

  it("doesn't recreate an occurrence the user deleted", () => {
    const rule = netflix({ startDate: '2026-11-14' });
    const deleted = existing(rule, ['2026-11'], '2026-11-15T10:00:00.000Z');
    expect(dueEntries([rule], deleted, '2026-11-20', fixedIds())).toEqual([]);
  });

  it('creates nothing the second time round', () => {
    const rules = [netflix({ startDate: '2026-09-14' }), savings({ startDate: '2026-09-01' })];
    const first = dueEntries(rules, [], '2026-11-20', fixedIds());
    expect(first).toHaveLength(6);
    expect(dueEntries(rules, first, '2026-11-20', fixedIds())).toEqual([]);
  });

  it('sorts entries from several rules by date', () => {
    const rules = [netflix({ startDate: '2026-10-14' }), savings({ startDate: '2026-10-01' })];
    const due = dueEntries(rules, [], '2026-11-20', fixedIds());
    expect(due.map((e) => [e.date, e.title])).toEqual([
      ['2026-10-01', 'Monthly savings'],
      ['2026-10-14', 'Netflix'],
      ['2026-11-01', 'Monthly savings'],
      ['2026-11-14', 'Netflix'],
    ]);
  });

  it('creates yearly entries once per year', () => {
    const rule = prime();
    expect(dueEntries([rule], [], '2026-11-25', fixedIds()).map((e) => e.periodKey)).toEqual([
      '2025',
      '2026',
    ]);
    expect(
      dueEntries([rule], existing(rule, ['2025']), '2026-11-25', fixedIds()).map((e) => e.date),
    ).toEqual(['2026-11-22']);
    expect(dueEntries([rule], existing(rule, ['2025']), '2026-11-21', fixedIds())).toEqual([]);
  });

  it('copies a spent template into a complete entry', () => {
    const [entry] = dueEntries([netflix({ startDate: '2026-11-14' })], [], '2026-11-14', {
      newId: () => 'new-1',
      now: NOW,
    });
    expect(entry).toEqual({
      kind: 'spent',
      id: 'new-1',
      amountPaise: 19900,
      title: 'Netflix',
      accountId: 'credit-card',
      via: null,
      tagIds: ['subscriptions'],
      date: '2026-11-14',
      repeatRuleId: 'netflix',
      periodKey: '2026-11',
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
    });
  });

  it('copies received and transfer templates too', () => {
    const due = dueEntries(
      [salary({ startDate: '2026-11-30' }), savings({ startDate: '2026-12-01' })],
      [],
      '2026-12-01',
      fixedIds(),
    );
    expect(due).toEqual([
      expect.objectContaining({
        kind: 'received',
        receivedType: 'income',
        accountId: 'sbi',
        amountPaise: 8500000,
        date: '2026-11-30',
        periodKey: '2026-11',
      }),
      expect.objectContaining({
        kind: 'transfer',
        fromAccountId: 'sbi',
        toAccountId: 'federal',
        amountPaise: 500000,
        date: '2026-12-01',
        periodKey: '2026-12',
      }),
    ]);
  });

  it("doesn't share the template's tag list with created entries", () => {
    const rule = netflix({ startDate: '2026-11-14' });
    const [entry] = dueEntries([rule], [], '2026-11-14', fixedIds());
    (entry as SpentEntry).tagIds.push('fun');
    expect(rule.template.kind === 'spent' && rule.template.tagIds).toEqual(['subscriptions']);
  });
});

describe('updateRule', () => {
  it('changes future entries only', () => {
    const rule = netflix({ startDate: '2026-09-14' });
    const past = existing(rule, ['2026-09', '2026-10']);
    const pricier = updateRule(rule, {
      template: { ...rule.template, amountPaise: 64900 } as RepeatRule['template'],
    });

    const due = dueEntries([pricier], past, '2026-11-20', fixedIds());
    expect(due.map((e) => [e.date, e.amountPaise])).toEqual([['2026-11-14', 64900]]);
    expect(past.map((e) => e.amountPaise)).toEqual([19900, 19900]);
    expect(rule.template.amountPaise).toBe(19900);
  });

  it("keeps a period's existing entry when the day moves", () => {
    const rule = netflix({ startDate: '2026-09-14' });
    const moved = updateRule(rule, { dayOfMonth: 20 });
    const due = dueEntries(
      [moved],
      existing(rule, ['2026-09', '2026-10', '2026-11']),
      '2026-12-25',
      fixedIds(),
    );
    expect(datesOf(due)).toEqual(['2026-12-20']);
  });

  it('keeps month null on monthly rules and set on yearly ones', () => {
    expect(updateRule(netflix(), { month: 3 }).month).toBeNull();
    expect(updateRule(prime(), { month: null }).month).toBe(11);
    expect(updateRule(prime(), { month: 12 }).month).toBe(12);
  });

  it('pauses and resumes', () => {
    const paused = updateRule(netflix(), { paused: true });
    expect(paused.paused).toBe(true);
    expect(updateRule(paused, { paused: false }).paused).toBe(false);
  });
});

describe('stopRule', () => {
  it('ends the rule today', () => {
    expect(stopRule(netflix(), '2026-11-11')).toEqual({ ...netflix(), endDate: '2026-11-11' });
  });

  it('never ends a rule before it starts', () => {
    const future = netflix({ startDate: '2026-12-14' });
    expect(stopRule(future, '2026-11-11').endDate).toBe('2026-12-14');
  });
});

describe('ruleFromEntry', () => {
  const spotify: SpentEntry = {
    kind: 'spent',
    id: 'spotify-nov',
    amountPaise: 11900,
    title: 'Spotify',
    date: '2026-11-03',
    accountId: 'credit-card',
    via: null,
    tagIds: ['subscriptions'],
    repeatRuleId: null,
    periodKey: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
  };

  it('makes a monthly rule from the entry and links the entry to it', () => {
    const { rule, entry } = ruleFromEntry(spotify, 'monthly', 'rule-spotify');
    expect(rule).toEqual({
      id: 'rule-spotify',
      template: {
        kind: 'spent',
        amountPaise: 11900,
        title: 'Spotify',
        accountId: 'credit-card',
        via: null,
        tagIds: ['subscriptions'],
      },
      frequency: 'monthly',
      dayOfMonth: 3,
      month: null,
      startDate: '2026-11-03',
      endDate: null,
      paused: false,
    });
    expect(entry).toEqual({ ...spotify, repeatRuleId: 'rule-spotify', periodKey: '2026-11' });
  });

  it('leaves identity, date and bookkeeping out of the template', () => {
    const { rule } = ruleFromEntry(spotify, 'monthly', 'rule-spotify');
    for (const field of [
      'id',
      'date',
      'repeatRuleId',
      'periodKey',
      'createdAt',
      'updatedAt',
      'deletedAt',
    ]) {
      expect(rule.template).not.toHaveProperty(field);
    }
  });

  it("doesn't create a second entry for the month it was made in", () => {
    const { rule, entry } = ruleFromEntry(spotify, 'monthly', 'rule-spotify');
    expect(datesOf(dueEntries([rule], [entry], '2026-12-05', fixedIds()))).toEqual(['2026-12-03']);
  });

  it('makes a yearly rule with the month set', () => {
    const { rule, entry } = ruleFromEntry(
      { ...spotify, title: 'Amazon Prime', amountPaise: 149900, date: '2026-11-22' },
      'yearly',
      'rule-prime',
    );
    expect(rule).toMatchObject({ frequency: 'yearly', dayOfMonth: 22, month: 11 });
    expect(entry.periodKey).toBe('2026');
  });

  it('works for received and transfer entries', () => {
    const transfer: Entry = {
      kind: 'transfer',
      id: 't1',
      amountPaise: 500000,
      title: 'Monthly savings',
      date: '2026-11-01',
      fromAccountId: 'sbi',
      toAccountId: 'federal',
      repeatRuleId: null,
      periodKey: null,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
    };
    expect(ruleFromEntry(transfer, 'monthly', 'r').rule.template).toEqual({
      kind: 'transfer',
      amountPaise: 500000,
      title: 'Monthly savings',
      fromAccountId: 'sbi',
      toAccountId: 'federal',
    });

    const refund: Entry = {
      kind: 'received',
      id: 'r1',
      receivedType: 'income',
      amountPaise: 8500000,
      title: 'Salary',
      date: '2026-11-30',
      accountId: 'sbi',
      via: null,
      repeatRuleId: null,
      periodKey: null,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
    };
    expect(ruleFromEntry(refund, 'monthly', 'r').rule).toMatchObject({
      dayOfMonth: 30,
      template: { kind: 'received', receivedType: 'income', accountId: 'sbi' },
    });
  });
});

describe('upcomingOccurrences', () => {
  const today = '2026-11-11';
  const rent = netflix({ id: 'rent', dayOfMonth: 11, startDate: '2026-01-11' });
  const spotifyRule = netflix({ id: 'spotify', dayOfMonth: 3, startDate: '2026-01-03' });

  it('lists the next 30 days of repeats, soonest first', () => {
    const upcoming = upcomingOccurrences(
      [netflix(), prime(), savings(), spotifyRule, rent],
      [],
      today,
    );
    expect(upcoming.map((p) => [p.date, p.rule.id])).toEqual([
      ['2026-11-14', 'netflix'],
      ['2026-11-22', 'prime'],
      ['2026-12-01', 'savings'],
      ['2026-12-03', 'spotify'],
      ['2026-12-11', 'rent'],
    ]);
  });

  it("starts tomorrow, since today's entry is created, not projected", () => {
    const upcoming = upcomingOccurrences([rent], [], today);
    expect(upcoming.map((p) => p.date)).toEqual(['2026-12-11']);
  });

  it('honours a shorter window', () => {
    const upcoming = upcomingOccurrences([netflix(), prime(), savings()], [], today, 7);
    expect(upcoming.map((p) => p.date)).toEqual(['2026-11-14']);
  });

  it('skips occurrences that already have an entry, and paused rules', () => {
    const paidEarly = existing(netflix(), ['2026-11']);
    expect(upcomingOccurrences([netflix()], paidEarly, today)).toEqual([]);
    expect(upcomingOccurrences([prime({ paused: true })], [], today)).toEqual([]);
  });
});

describe('projectedOccurrences', () => {
  it('sorts by date, then rule id', () => {
    const b = netflix({ id: 'b-rule' });
    const a = netflix({ id: 'a-rule' });
    const projected = projectedOccurrences([b, a], [], '2026-11-01', '2026-12-31');
    expect(projected.map((p) => [p.date, p.rule.id])).toEqual([
      ['2026-11-14', 'a-rule'],
      ['2026-11-14', 'b-rule'],
      ['2026-12-14', 'a-rule'],
      ['2026-12-14', 'b-rule'],
    ]);
  });

  it('carries the period key for each projection', () => {
    expect(projectedOccurrences([prime()], [], '2026-11-01', '2026-11-30')).toEqual([
      { date: '2026-11-22', periodKey: '2026', rule: prime() },
    ]);
  });
});

describe('nextOccurrence', () => {
  it('finds the next date strictly after the given one', () => {
    expect(nextOccurrence(netflix(), '2026-11-11')).toBe('2026-11-14');
    expect(nextOccurrence(netflix(), '2026-11-14')).toBe('2026-12-14');
  });

  it('handles clamped month ends and years', () => {
    const day31 = netflix({ dayOfMonth: 31, startDate: '2026-01-31' });
    expect(nextOccurrence(day31, '2026-11-30')).toBe('2026-12-31');
    expect(nextOccurrence(day31, '2027-01-31')).toBe('2027-02-28');
    expect(nextOccurrence(prime(), '2026-11-22')).toBe('2027-11-22');
  });

  it("waits for the rule's start date", () => {
    const later = netflix({ dayOfMonth: 5, startDate: '2026-12-05' });
    expect(nextOccurrence(later, '2026-11-11')).toBe('2026-12-05');
  });

  it('returns null once the rule has ended', () => {
    const ending = netflix({ endDate: '2026-12-01' });
    expect(nextOccurrence(ending, '2026-11-11')).toBe('2026-11-14');
    expect(nextOccurrence(ending, '2026-11-14')).toBeNull();
    expect(nextOccurrence(ending, '2026-12-05')).toBeNull();
  });
});
