import { describe, expect, it } from 'vitest';
import {
  accountMonthFigures,
  budgetStatus,
  compareWithPreviousMonth,
  dailyReferencePaise,
  dayTotals,
  entriesInMonth,
  heatLevel,
  lastMonths,
  missedDays,
  shiftMonth,
  spentByAccount,
  spentByTag,
  topWithOther,
  totals,
  type MonthKey,
} from './calc';
import { dueEntries, projectedOccurrences, upcomingOccurrences } from './repeat';
import type { Account, Entry, RepeatRule } from './types';

/**
 * Property tests: hundreds of random entries, checked against rules that
 * must always hold, so no screen can ever disagree with another.
 * A seeded generator keeps every run identical (and failures reproducible).
 */

function generator(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T,
  };
}

const ACCOUNTS: Account[] = [
  {
    id: 'sbi',
    name: 'SBI',
    type: 'bank',
    isSavings: false,
    color: '#FF8A3D',
    archived: false,
    sortOrder: 0,
  },
  {
    id: 'cub',
    name: 'CUB',
    type: 'bank',
    isSavings: false,
    color: '#3DB2FF',
    archived: false,
    sortOrder: 1,
  },
  {
    id: 'fed',
    name: 'Federal',
    type: 'bank',
    isSavings: true,
    color: '#7FE3C1',
    archived: false,
    sortOrder: 2,
  },
  {
    id: 'card',
    name: 'Card',
    type: 'credit',
    isSavings: false,
    color: '#3D2BE8',
    archived: false,
    sortOrder: 3,
  },
  {
    id: 'wallet',
    name: 'Wallet',
    type: 'wallet',
    isSavings: false,
    color: '#FFC83D',
    archived: false,
    sortOrder: 4,
  },
];
const TAGS = ['food', 'groceries', 'travel', 'bills', 'shopping', 'unknown'];
const MONTHS: MonthKey[] = ['2026-09', '2026-10', '2026-11'];

function randomEntries(seed: number, count: number): Entry[] {
  const g = generator(seed);
  return Array.from({ length: count }, (_, i): Entry => {
    const month = g.pick(MONTHS);
    const day = g.int(1, month === '2026-09' || month === '2026-11' ? 30 : 31);
    const base = {
      id: `e${seed}-${i}`,
      amountPaise: g.int(1, 2_000_000),
      title: '',
      date: `${month}-${String(day).padStart(2, '0')}`,
      repeatRuleId: null,
      periodKey: null,
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
      deletedAt: g.next() < 0.1 ? '2026-11-02T00:00:00.000Z' : null,
    };
    const roll = g.next();
    if (roll < 0.6) {
      const tagCount = g.int(1, 3);
      return {
        ...base,
        kind: 'spent',
        accountId: g.pick(ACCOUNTS).id,
        via: null,
        tagIds: Array.from({ length: tagCount }, () => g.pick(TAGS)),
      };
    }
    if (roll < 0.8) {
      return {
        ...base,
        kind: 'received',
        receivedType: g.pick(['cashback', 'refund', 'income'] as const),
        accountId: g.pick(ACCOUNTS).id,
        via: null,
      };
    }
    const from = g.pick(ACCOUNTS);
    const to = g.pick(ACCOUNTS.filter((a) => a.id !== from.id));
    return { ...base, kind: 'transfer', fromAccountId: from.id, toAccountId: to.id };
  });
}

const sum = (list: ReadonlyArray<{ amountPaise: number }>) =>
  list.reduce((s, x) => s + x.amountPaise, 0);
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

describe('calculation invariants over random data', () => {
  it.each(SEEDS)('seed %i: every breakdown adds up', (seed) => {
    const all = randomEntries(seed, 400);
    for (const month of MONTHS) {
      const inMonth = entriesInMonth(all, month);
      const t = totals(inMonth, ACCOUNTS);

      expect(inMonth.every((e) => e.deletedAt === null && e.date.startsWith(month))).toBe(true);
      expect(t.actuallySpentPaise).toBe(t.spentPaise - t.gotBackPaise);
      expect(sum(spentByTag(inMonth))).toBe(t.spentPaise);
      expect(sum(spentByAccount(inMonth))).toBe(t.spentPaise);
      expect(sum(topWithOther(spentByTag(inMonth)))).toBe(t.spentPaise);
      expect(topWithOther(spentByTag(inMonth)).length).toBeLessThanOrEqual(6);

      const days = [...dayTotals(all, month).values()];
      expect(days.reduce((s, d) => s + d.spentPaise, 0)).toBe(t.spentPaise);
      expect(days.reduce((s, d) => s + d.gotBackPaise, 0)).toBe(t.gotBackPaise);
      expect(days.reduce((s, d) => s + d.entryCount, 0)).toBe(inMonth.length);

      const perAccount = [...accountMonthFigures(all, ACCOUNTS, month).values()];
      expect(perAccount.reduce((s, a) => s + a.spentPaise, 0)).toBe(t.spentPaise);
      expect(perAccount.reduce((s, a) => s + a.savedPaise, 0)).toBe(t.savedPaise);
      expect(perAccount.reduce((s, a) => s + a.movedInPaise, 0)).toBe(
        perAccount.reduce((s, a) => s + a.movedOutPaise, 0),
      );

      expect(lastMonths(all, ACCOUNTS, month).at(-1)?.actuallySpentPaise).toBe(
        t.actuallySpentPaise,
      );
    }
  });

  it.each(SEEDS)(
    'seed %i: transfers never count as spending, deleted entries never count',
    (seed) => {
      const all = randomEntries(seed, 300);
      const noTransfers = all.filter((e) => e.kind !== 'transfer');
      const noDeleted = all.filter((e) => e.deletedAt === null);
      for (const month of MONTHS) {
        const t = totals(entriesInMonth(all, month), ACCOUNTS);
        const withoutTransfers = totals(entriesInMonth(noTransfers, month), ACCOUNTS);
        expect(withoutTransfers.spentPaise).toBe(t.spentPaise);
        expect(withoutTransfers.actuallySpentPaise).toBe(t.actuallySpentPaise);
        expect(withoutTransfers.incomePaise).toBe(t.incomePaise);
        expect(totals(noDeleted, ACCOUNTS)).toEqual(totals(all, ACCOUNTS));
      }
    },
  );

  it.each(SEEDS)('seed %i: past months compare whole months; budget and left agree', (seed) => {
    const all = randomEntries(seed, 300);
    const oct = compareWithPreviousMonth(all, ACCOUNTS, '2026-10', '2026-11-15');
    const octTotal = totals(entriesInMonth(all, '2026-10'), ACCOUNTS).actuallySpentPaise;
    const sepTotal = totals(entriesInMonth(all, '2026-09'), ACCOUNTS).actuallySpentPaise;
    expect(oct).toMatchObject({
      currentPaise: octTotal,
      previousPaise: sepTotal,
      throughDay: null,
    });
    expect(oct.differencePaise).toBe(octTotal - sepTotal);

    // Current month: the same days of last month, never more.
    const nov = compareWithPreviousMonth(all, ACCOUNTS, '2026-11', '2026-11-15');
    const firstHalfOct = all.filter((e) => e.date >= '2026-10-01' && e.date <= '2026-10-15');
    expect(nov.previousPaise).toBe(totals(firstHalfOct, ACCOUNTS).actuallySpentPaise);

    const budget = budgetStatus(octTotal, 3_000_000, '2026-10', '2026-11-15');
    expect(budget?.leftPaise).toBe(3_000_000 - octTotal);
    expect(budget?.pace).toBeNull();
  });

  it('missed days are exactly the past days without entries', () => {
    const all = randomEntries(7, 60);
    const missed = new Set(missedDays(all, '2026-11', '2026-11-20'));
    for (let day = 1; day <= 30; day++) {
      const date = `2026-11-${String(day).padStart(2, '0')}`;
      const logged = all.some((e) => e.deletedAt === null && e.date === date);
      expect(missed.has(date)).toBe(day < 20 && !logged);
    }
  });

  it('heat never goes down as spending goes up', () => {
    const all = randomEntries(3, 200);
    for (const budget of [null, 3_000_000, 50_000]) {
      const reference = dailyReferencePaise(all, '2026-10', budget);
      let previous = 0;
      for (let spent = 0; spent <= 10_000_000; spent += 7_919) {
        const level = heatLevel(spent, reference);
        expect(level).toBeGreaterThanOrEqual(previous);
        previous = level;
      }
    }
  });

  it('shifts months across years both ways', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-11', -23)).toBe('2024-12');
  });
});

describe('repeat engine invariants over random rules', () => {
  function randomRules(seed: number): RepeatRule[] {
    const g = generator(seed * 31);
    return Array.from({ length: 12 }, (_, i): RepeatRule => {
      const yearly = g.next() < 0.3;
      const start = `2025-${String(g.int(1, 12)).padStart(2, '0')}-${String(g.int(1, 28)).padStart(2, '0')}`;
      return {
        id: `r${seed}-${i}`,
        template: {
          kind: 'spent',
          amountPaise: g.int(100, 500_000),
          title: `Rule ${i}`,
          accountId: 'card',
          via: null,
          tagIds: ['bills'],
        },
        frequency: yearly ? 'yearly' : 'monthly',
        dayOfMonth: g.int(1, 31),
        month: yearly ? g.int(1, 12) : null,
        startDate: start,
        endDate: g.next() < 0.2 ? '2026-06-30' : null,
        paused: g.next() < 0.1,
      };
    });
  }

  let counter = 0;
  const ids = { newId: () => `new-${counter++}`, now: '2026-11-28T00:00:00.000Z' };

  it.each(SEEDS)(
    'seed %i: catches up once, within each rule’s dates, one entry per period',
    (seed) => {
      const rules = randomRules(seed);
      const today = '2026-11-28';
      const created = dueEntries(rules, [], today, ids);

      expect(dueEntries(rules, created, today, ids)).toEqual([]);
      const keys = created.map((e) => `${e.repeatRuleId}|${e.periodKey}`);
      expect(new Set(keys).size).toBe(keys.length);
      for (const entry of created) {
        const rule = rules.find((r) => r.id === entry.repeatRuleId)!;
        expect(rule.paused).toBe(false);
        expect(entry.date >= rule.startDate && entry.date <= today).toBe(true);
        if (rule.endDate) expect(entry.date <= rule.endDate).toBe(true);
        expect(entry.amountPaise).toBe(rule.template.amountPaise);
      }

      // Deleting entries doesn't make them come back.
      const deleted = created.map((e) => ({ ...e, deletedAt: ids.now }));
      expect(dueEntries(rules, deleted, today, ids)).toEqual([]);

      // Projections are never in the past and never duplicate a stored entry.
      const upcoming = upcomingOccurrences(rules, created, today, 60);
      expect(upcoming.every((p) => p.date > today)).toBe(true);
      const projectedPast = projectedOccurrences(rules, created, '2025-01-01', today);
      expect(projectedPast).toEqual([]);
    },
  );
});

describe('speed with 10,000 entries', () => {
  it('computes everything Home, Calendar and Insights need well under 100 ms', () => {
    const all = randomEntries(99, 10_000);
    const started = performance.now();
    for (const month of MONTHS) {
      const inMonth = entriesInMonth(all, month);
      const t = totals(inMonth, ACCOUNTS);
      budgetStatus(t.actuallySpentPaise, 3_000_000, month, '2026-11-15');
      compareWithPreviousMonth(all, ACCOUNTS, month, '2026-11-15');
      topWithOther(spentByTag(inMonth));
      spentByAccount(inMonth);
      dayTotals(all, month);
      missedDays(all, month, '2026-11-15');
      dailyReferencePaise(all, month, 3_000_000);
      lastMonths(all, ACCOUNTS, month);
      accountMonthFigures(all, ACCOUNTS, month);
    }
    const perScreenUpdate = (performance.now() - started) / MONTHS.length;
    expect(perScreenUpdate).toBeLessThan(100);
  });
});
