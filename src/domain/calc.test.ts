import { describe, expect, it } from 'vitest';
import {
  accountMonthFigures,
  budgetStatus,
  compareWithPreviousMonth,
  dailyReferencePaise,
  dayTotals,
  daysInMonthKey,
  entriesInMonth,
  entriesOnDay,
  heatLevel,
  lastMonths,
  liveEntries,
  missedDays,
  monthOf,
  OTHER_ID,
  shiftMonth,
  spentByAccount,
  spentByTag,
  subscriptionsPerMonthPaise,
  moneyInByType,
  topWithOther,
  totals,
} from './calc';
import {
  SAMPLE_ACCOUNTS,
  SAMPLE_BUDGET_PAISE,
  SAMPLE_ENTRIES,
  SAMPLE_REPEAT_RULES,
  SAMPLE_TAGS,
  SAMPLE_TODAY,
} from './sample';
import type { Account, Entry, LocalDate, ReceivedType, RepeatRule } from './types';

const rupees = (value: number) => value * 100;
const NOV = '2026-11';
const november = entriesInMonth(SAMPLE_ENTRIES, NOV);
const novTotals = totals(november, SAMPLE_ACCOUNTS);

// Small builders for hand-made cases.
let nextId = 0;
const base = (date: LocalDate) => ({
  id: `t${++nextId}`,
  title: '',
  date,
  repeatRuleId: null,
  periodKey: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
});
const spend = (date: LocalDate, amount: number, accountId = 'a', tagIds = ['food']): Entry => ({
  ...base(date),
  kind: 'spent',
  amountPaise: rupees(amount),
  accountId,
  via: null,
  tagIds,
});
const receive = (
  date: LocalDate,
  amount: number,
  receivedType: ReceivedType = 'refund',
): Entry => ({
  ...base(date),
  kind: 'received',
  receivedType,
  amountPaise: rupees(amount),
  accountId: 'a',
  via: null,
});
const move = (date: LocalDate, amount: number, from: string, to: string): Entry => ({
  ...base(date),
  kind: 'transfer',
  amountPaise: rupees(amount),
  fromAccountId: from,
  toAccountId: to,
});
const acct = (id: string, isSavings = false): Account => ({
  id,
  name: id,
  type: 'bank',
  isSavings,
  color: '#000000',
  archived: false,
  sortOrder: 0,
});

describe('months', () => {
  it('shifts across year ends', () => {
    expect(shiftMonth('2026-11', 1)).toBe('2026-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-11', -17)).toBe('2025-06');
    expect(shiftMonth('2026-11', 0)).toBe('2026-11');
  });

  it('knows month lengths, including leap years', () => {
    expect(daysInMonthKey('2026-11')).toBe(30);
    expect(daysInMonthKey('2026-10')).toBe(31);
    expect(daysInMonthKey('2027-02')).toBe(28);
    expect(daysInMonthKey('2028-02')).toBe(29);
  });

  it('refuses malformed months', () => {
    expect(() => shiftMonth('2026-13', 1)).toThrow(RangeError);
    expect(() => daysInMonthKey('2026-1')).toThrow(RangeError);
  });

  it('takes the month of a date', () => {
    expect(monthOf('2026-11-08')).toBe('2026-11');
  });
});

describe('filtering', () => {
  const deleted = { ...spend('2026-11-05', 999), deletedAt: '2026-11-06T00:00:00.000Z' };
  const entries = [...SAMPLE_ENTRIES, deleted];

  it('skips deleted entries everywhere', () => {
    expect(liveEntries(entries)).toHaveLength(SAMPLE_ENTRIES.length);
    expect(entriesOnDay(entries, '2026-11-05')).toEqual([]);
    expect(entriesInMonth(entries, NOV)).toHaveLength(november.length);
    expect(totals([deleted], [])).toMatchObject({ spentPaise: 0, actuallySpentPaise: 0 });
  });

  it('finds a day’s entries', () => {
    expect(
      entriesOnDay(SAMPLE_ENTRIES, '2026-11-09')
        .map((e) => e.title)
        .sort(),
    ).toEqual(['Amazon refund', 'Haircut', 'Zepto']);
  });
});

describe('totals (spec examples, November sample)', () => {
  it('Spent ₹11,028', () => expect(novTotals.spentPaise).toBe(rupees(11_028)));
  it('Got back ₹469', () => expect(novTotals.gotBackPaise).toBe(rupees(469)));
  it('Actually spent ₹10,559', () => expect(novTotals.actuallySpentPaise).toBe(rupees(10_559)));
  it('Saved ₹5,000', () => expect(novTotals.savedPaise).toBe(rupees(5_000)));
  it('no income in the sample', () => expect(novTotals.incomePaise).toBe(0));

  it('never counts transfers as spending or income', () => {
    const t = totals([move('2026-11-10', 8400, 'sbi', 'credit-card')], SAMPLE_ACCOUNTS);
    expect(t).toEqual({
      spentPaise: 0,
      gotBackPaise: 0,
      actuallySpentPaise: 0,
      incomePaise: 0,
      savedPaise: 0,
    });
  });

  it('keeps income separate from got back', () => {
    const t = totals([spend('2026-11-01', 100), receive('2026-11-02', 50000, 'income')], []);
    expect(t).toMatchObject({ actuallySpentPaise: rupees(100), incomePaise: rupees(50000) });
  });

  it('lets actually spent go below zero', () => {
    const t = totals([spend('2026-11-01', 100), receive('2026-11-02', 349, 'refund')], []);
    expect(t.actuallySpentPaise).toBe(rupees(-249));
  });

  it('counts saved in, out, and not between savings accounts', () => {
    const accounts = [acct('bank'), acct('save1', true), acct('save2', true)];
    expect(totals([move('2026-11-01', 5000, 'bank', 'save1')], accounts).savedPaise).toBe(
      rupees(5000),
    );
    expect(totals([move('2026-11-01', 2000, 'save1', 'bank')], accounts).savedPaise).toBe(
      rupees(-2000),
    );
    expect(totals([move('2026-11-01', 2000, 'save1', 'save2')], accounts).savedPaise).toBe(0);
    // An id that isn't in the accounts list counts as non-savings.
    expect(totals([move('2026-11-01', 100, 'gone', 'save1')], accounts).savedPaise).toBe(
      rupees(100),
    );
  });
});

describe('budgetStatus', () => {
  const status = budgetStatus(novTotals.actuallySpentPaise, SAMPLE_BUDGET_PAISE, NOV, SAMPLE_TODAY);

  it('matches the spec: 35% used, 37% gone, on pace, ₹19,441 left, ₹1,023 a day', () => {
    expect(status).toEqual({
      budgetPaise: rupees(30_000),
      usedPercent: 35,
      monthGonePercent: 37,
      dayOfMonth: 11,
      daysInMonth: 30,
      pace: 'on-pace',
      leftPaise: rupees(19_441),
      leftPerDayPaise: rupees(1_023),
    });
  });

  it('is null without a budget', () => {
    expect(budgetStatus(rupees(100), null, NOV, SAMPLE_TODAY)).toBeNull();
  });

  it('is ahead of pace when budget used passes month gone', () => {
    expect(budgetStatus(rupees(12_000), rupees(30_000), NOV, SAMPLE_TODAY)?.pace).toBe('ahead');
  });

  it('has no pace or per-day figure for a past month', () => {
    const past = budgetStatus(rupees(27_840), rupees(30_000), '2026-10', SAMPLE_TODAY);
    expect(past).toMatchObject({
      usedPercent: 93,
      monthGonePercent: null,
      dayOfMonth: null,
      daysInMonth: 31,
      pace: null,
      leftPaise: rupees(2_160),
      leftPerDayPaise: null,
    });
  });

  it('shows 0 a day when over budget, and nothing on the last day', () => {
    expect(budgetStatus(rupees(31_000), rupees(30_000), NOV, SAMPLE_TODAY)).toMatchObject({
      usedPercent: 103,
      leftPaise: rupees(-1_000),
      leftPerDayPaise: 0,
    });
    expect(budgetStatus(rupees(100), rupees(30_000), NOV, '2026-11-30')?.leftPerDayPaise).toBe(
      null,
    );
  });

  it('never shows a negative percent used', () => {
    expect(budgetStatus(rupees(-200), rupees(30_000), NOV, SAMPLE_TODAY)?.usedPercent).toBe(0);
  });
});

describe('compareWithPreviousMonth', () => {
  it('compares 1–11 Nov with 1–11 Oct: ₹1,751 less, 14% lower', () => {
    expect(compareWithPreviousMonth(SAMPLE_ENTRIES, SAMPLE_ACCOUNTS, NOV, SAMPLE_TODAY)).toEqual({
      currentPaise: rupees(10_559),
      previousPaise: rupees(12_310),
      differencePaise: rupees(-1_751),
      percent: 14,
      throughDay: 11,
      previousMonth: '2026-10',
    });
  });

  it('compares whole months for a past month', () => {
    expect(
      compareWithPreviousMonth(SAMPLE_ENTRIES, SAMPLE_ACCOUNTS, '2026-10', SAMPLE_TODAY),
    ).toEqual({
      currentPaise: rupees(27_840),
      previousPaise: rupees(29_400),
      differencePaise: rupees(-1_560),
      percent: 5,
      throughDay: null,
      previousMonth: '2026-09',
    });
  });

  it('caps the compared days at last month’s length', () => {
    // On 31 Mar 2027: all of 1–31 Mar against all of February (28 days).
    const entries = [
      spend('2027-02-10', 1000),
      spend('2027-02-28', 500),
      spend('2027-03-29', 300),
      spend('2027-03-31', 200),
      spend('2027-04-01', 9999),
    ];
    expect(compareWithPreviousMonth(entries, [], '2027-03', '2027-03-31')).toMatchObject({
      currentPaise: rupees(500),
      previousPaise: rupees(1_500),
      throughDay: 28,
    });
    // On 10 Mar, only days 1–10 count in both months.
    expect(compareWithPreviousMonth(entries, [], '2027-03', '2027-03-10')).toMatchObject({
      currentPaise: 0,
      previousPaise: rupees(1_000),
      throughDay: 10,
      percent: 100,
    });
  });

  it('has no percent when last month had nothing', () => {
    expect(
      compareWithPreviousMonth([spend('2026-11-02', 50)], [], NOV, SAMPLE_TODAY),
    ).toMatchObject({ previousPaise: 0, differencePaise: rupees(50), percent: null });
  });
});

describe('by tag and by account', () => {
  const byTag = spentByTag(november);
  const byAccount = spentByAccount(november);

  it('groups November by main tag', () => {
    expect(byTag).toEqual([
      { id: 'shopping', amountPaise: rupees(2_499) },
      { id: 'groceries', amountPaise: rupees(2_100) },
      { id: 'bills', amountPaise: rupees(1_860) },
      { id: 'food', amountPaise: rupees(1_710) },
      { id: 'travel', amountPaise: rupees(1_320) },
      { id: 'fun', amountPaise: rupees(620) },
      { id: 'unknown', amountPaise: rupees(500) },
      { id: 'personal', amountPaise: rupees(300) },
      { id: 'subscriptions', amountPaise: rupees(119) },
    ]);
  });

  it('adds up to Spent', () => {
    const sum = (shares: { amountPaise: number }[]) =>
      shares.reduce((total, share) => total + share.amountPaise, 0);
    expect(sum(byTag)).toBe(novTotals.spentPaise);
    expect(sum(byAccount)).toBe(novTotals.spentPaise);
  });

  it('counts only the first tag, and Unknown when there is none', () => {
    expect(
      spentByTag([
        spend('2026-11-01', 100, 'a', ['food', 'fun']),
        spend('2026-11-01', 50, 'a', []),
      ]),
    ).toEqual([
      { id: 'food', amountPaise: rupees(100) },
      { id: 'unknown', amountPaise: rupees(50) },
    ]);
  });

  it('groups November by account', () => {
    expect(byAccount).toEqual([
      { id: 'credit-card', amountPaise: rupees(3_338) },
      { id: 'sbi', amountPaise: rupees(2_560) },
      { id: 'cub', amountPaise: rupees(2_160) },
      { id: 'slice', amountPaise: rupees(950) },
      { id: 'amazon-pay-wallet', amountPaise: rupees(860) },
      { id: 'amazon-pay-later', amountPaise: rupees(620) },
      { id: 'cash', amountPaise: rupees(540) },
    ]);
  });

  it('shows the top 5 and groups the rest as Other (₹1,539)', () => {
    expect(topWithOther(byTag)).toEqual([
      { id: 'shopping', amountPaise: rupees(2_499) },
      { id: 'groceries', amountPaise: rupees(2_100) },
      { id: 'bills', amountPaise: rupees(1_860) },
      { id: 'food', amountPaise: rupees(1_710) },
      { id: 'travel', amountPaise: rupees(1_320) },
      { id: OTHER_ID, amountPaise: rupees(1_539) },
    ]);
  });

  it('leaves out Other when there are 5 or fewer', () => {
    expect(topWithOther(byTag.slice(0, 5)).map((s) => s.id)).not.toContain(OTHER_ID);
    expect(topWithOther([], 5)).toEqual([]);
  });

  it('breaks ties by id so the order is stable', () => {
    expect(
      spentByTag([spend('2026-11-01', 100, 'a', ['b']), spend('2026-11-01', 100, 'a', ['a'])]).map(
        (s) => s.id,
      ),
    ).toEqual(['a', 'b']);
  });
});

describe('calendar', () => {
  const days = dayTotals(SAMPLE_ENTRIES, NOV);

  it('totals 8 Nov at ₹1,450', () => {
    expect(days.get('2026-11-08')).toEqual({
      spentPaise: rupees(1_450),
      gotBackPaise: 0,
      entryCount: 2,
    });
  });

  it('counts got back and every entry kind on a day', () => {
    expect(days.get('2026-11-09')).toEqual({
      spentPaise: rupees(1_160),
      gotBackPaise: rupees(349),
      entryCount: 3,
    });
    // 1 Nov: D-Mart plus the savings transfer, which isn't spending.
    expect(days.get('2026-11-01')).toEqual({
      spentPaise: rupees(1_240),
      gotBackPaise: 0,
      entryCount: 2,
    });
  });

  it('only lists days with entries, in date order', () => {
    expect([...days.keys()]).toEqual([
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-11-06',
      '2026-11-07',
      '2026-11-08',
      '2026-11-09',
      '2026-11-10',
      '2026-11-11',
    ]);
  });

  it('matches the Home list total for each day', () => {
    for (const [date, day] of days) {
      const spent = entriesOnDay(SAMPLE_ENTRIES, date)
        .filter((e) => e.kind === 'spent')
        .reduce((sum, e) => sum + e.amountPaise, 0);
      expect(day.spentPaise).toBe(spent);
    }
  });

  it('finds 5 Nov as the only missed day', () => {
    expect(missedDays(SAMPLE_ENTRIES, NOV, SAMPLE_TODAY)).toEqual(['2026-11-05']);
  });

  it('never marks today, the future or other months as missed', () => {
    expect(missedDays([], NOV, '2026-11-01')).toEqual([]);
    expect(missedDays([], NOV, '2026-11-03')).toEqual(['2026-11-01', '2026-11-02']);
    expect(missedDays([], '2026-10', SAMPLE_TODAY)).toEqual([]);
  });

  it('uses budget ÷ days in month as the daily reference', () => {
    expect(dailyReferencePaise(SAMPLE_ENTRIES, NOV, SAMPLE_BUDGET_PAISE)).toBe(rupees(1_000));
  });

  it('falls back to the median spending day with no budget', () => {
    // Odd count: the middle day. Even count: the mean of the two middle days.
    const entries = [spend('2026-11-01', 100), spend('2026-11-02', 300), spend('2026-11-03', 900)];
    expect(dailyReferencePaise(entries, NOV, null)).toBe(rupees(300));
    const even = [...entries, spend('2026-11-04', 1000)];
    expect(dailyReferencePaise(even, NOV, null)).toBe(rupees(600));
    expect(dailyReferencePaise([], NOV, null)).toBeNull();
    // Days with only money in or transfers don't count.
    expect(dailyReferencePaise([receive('2026-11-01', 100)], NOV, null)).toBeNull();
  });

  it('colors days by how they compare with a ₹1,000 reference', () => {
    const ref = rupees(1_000);
    expect(heatLevel(0, ref)).toBe(0);
    expect(heatLevel(rupees(299), ref)).toBe(1);
    expect(heatLevel(rupees(300), ref)).toBe(2);
    expect(heatLevel(rupees(999), ref)).toBe(2);
    expect(heatLevel(rupees(1_000), ref)).toBe(3);
    expect(heatLevel(rupees(1_999), ref)).toBe(3);
    expect(heatLevel(rupees(2_000), ref)).toBe(4);
  });

  it('shows any spending as level 2 with no reference', () => {
    expect(heatLevel(rupees(5), null)).toBe(2);
    expect(heatLevel(0, null)).toBe(0);
  });
});

describe('insights', () => {
  it('gives the last 6 months of actually spent', () => {
    expect(lastMonths(SAMPLE_ENTRIES, SAMPLE_ACCOUNTS, NOV)).toEqual([
      { month: '2026-06', actuallySpentPaise: rupees(24_300) },
      { month: '2026-07', actuallySpentPaise: rupees(26_900) },
      { month: '2026-08', actuallySpentPaise: rupees(22_150) },
      { month: '2026-09', actuallySpentPaise: rupees(29_400) },
      { month: '2026-10', actuallySpentPaise: rupees(27_840) },
      { month: '2026-11', actuallySpentPaise: rupees(10_559) },
    ]);
  });

  it('includes empty months and other counts', () => {
    expect(lastMonths(SAMPLE_ENTRIES, SAMPLE_ACCOUNTS, '2026-06', 2)).toEqual([
      { month: '2026-05', actuallySpentPaise: 0 },
      { month: '2026-06', actuallySpentPaise: rupees(24_300) },
    ]);
  });

  it('costs subscriptions at ₹443 a month', () => {
    expect(subscriptionsPerMonthPaise(SAMPLE_REPEAT_RULES, SAMPLE_TODAY)).toBe(rupees(443));
  });

  it('leaves out paused, ended, future and non-spending rules', () => {
    const netflix = SAMPLE_REPEAT_RULES.find((r) => r.id === 'netflix') as RepeatRule;
    const rules: RepeatRule[] = [
      netflix,
      { ...netflix, id: 'paused', paused: true },
      { ...netflix, id: 'ended', endDate: '2026-10-31' },
      { ...netflix, id: 'future', startDate: '2026-12-01' },
    ];
    expect(subscriptionsPerMonthPaise(rules, SAMPLE_TODAY)).toBe(rupees(199));
    // The savings transfer rule is never a subscription.
    expect(
      subscriptionsPerMonthPaise(
        SAMPLE_REPEAT_RULES.filter((r) => r.id === 'monthly-savings'),
        SAMPLE_TODAY,
      ),
    ).toBe(0);
  });

  it('gives each account this month’s figures', () => {
    const figures = accountMonthFigures(SAMPLE_ENTRIES, SAMPLE_ACCOUNTS, NOV);
    expect(figures.size).toBe(SAMPLE_ACCOUNTS.length);
    expect(figures.get('sbi')).toEqual({
      spentPaise: rupees(2_560),
      receivedPaise: 0,
      movedInPaise: 0,
      movedOutPaise: rupees(13_400),
      savedPaise: 0,
    });
    expect(figures.get('federal')).toEqual({
      spentPaise: 0,
      receivedPaise: 0,
      movedInPaise: rupees(5_000),
      movedOutPaise: 0,
      savedPaise: rupees(5_000),
    });
    expect(figures.get('credit-card')).toMatchObject({
      spentPaise: rupees(3_338),
      receivedPaise: rupees(120),
      movedInPaise: rupees(8_400),
    });
    expect(figures.get('amazon-pay-wallet')).toMatchObject({ receivedPaise: rupees(349) });
  });

  it('gives zeros to unused accounts and ignores unknown ones', () => {
    const figures = accountMonthFigures(
      [spend('2026-11-01', 100, 'not-listed')],
      [acct('empty')],
      NOV,
    );
    expect([...figures.keys()]).toEqual(['empty']);
    expect(figures.get('empty')).toEqual({
      spentPaise: 0,
      receivedPaise: 0,
      movedInPaise: 0,
      movedOutPaise: 0,
      savedPaise: 0,
    });
  });
});

describe('sample data', () => {
  const accountById = new Map(SAMPLE_ACCOUNTS.map((a) => [a.id, a]));
  const tagIds = new Set(SAMPLE_TAGS.map((t) => t.id));

  it('has unique ids and whole-paise amounts above zero', () => {
    expect(new Set(SAMPLE_ENTRIES.map((e) => e.id)).size).toBe(SAMPLE_ENTRIES.length);
    for (const entry of SAMPLE_ENTRIES) {
      expect(Number.isSafeInteger(entry.amountPaise) && entry.amountPaise > 0).toBe(true);
    }
  });

  it('only uses known accounts and tags, and Via only for bank accounts', () => {
    for (const entry of SAMPLE_ENTRIES) {
      if (entry.kind === 'transfer') {
        expect(accountById.has(entry.fromAccountId)).toBe(true);
        expect(accountById.has(entry.toAccountId)).toBe(true);
        expect(entry.fromAccountId).not.toBe(entry.toAccountId);
        continue;
      }
      const account = accountById.get(entry.accountId);
      expect(account, entry.id).toBeDefined();
      if (entry.via !== null) expect(account?.type, entry.id).toBe('bank');
      if (entry.kind === 'spent') {
        expect(entry.tagIds.length).toBeGreaterThan(0);
        for (const id of entry.tagIds) expect(tagIds.has(id), entry.id).toBe(true);
      }
    }
  });

  it('has an entry for every repeat period due by 11 Nov, and none after', () => {
    for (const rule of SAMPLE_REPEAT_RULES) {
      const due: { date: LocalDate; periodKey: string }[] = [];
      for (
        let month = monthOf(rule.startDate);
        month <= monthOf(SAMPLE_TODAY);
        month = shiftMonth(month, 1)
      ) {
        if (rule.frequency === 'yearly' && Number(month.slice(5)) !== rule.month) continue;
        const day = Math.min(rule.dayOfMonth, daysInMonthKey(month));
        const date = `${month}-${String(day).padStart(2, '0')}`;
        if (date < rule.startDate || date > SAMPLE_TODAY) continue;
        due.push({ date, periodKey: rule.frequency === 'monthly' ? month : month.slice(0, 4) });
      }
      const made = SAMPLE_ENTRIES.filter((e) => e.repeatRuleId === rule.id);
      expect(
        made.map((e) => ({ date: e.date, periodKey: e.periodKey })),
        rule.id,
      ).toEqual(due);
      for (const entry of made) {
        expect(entry.kind).toBe(rule.template.kind);
        expect(entry.amountPaise).toBe(rule.template.amountPaise);
      }
    }
    expect(SAMPLE_ENTRIES.some((e) => e.repeatRuleId === 'amazon-prime')).toBe(false);
    expect(SAMPLE_ENTRIES.some((e) => e.repeatRuleId === 'netflix' && e.periodKey === NOV)).toBe(
      false,
    );
  });

  it('has nothing after today', () => {
    expect(SAMPLE_ENTRIES.every((e) => e.date <= SAMPLE_TODAY)).toBe(true);
  });
});

describe('kinds of money in', () => {
  const entries = [
    spend('2026-10-02', 1000),
    receive('2026-10-03', 100, 'cashback'),
    receive('2026-10-04', 50, 'refund'),
    receive('2026-10-07', 96072, 'salary'),
    receive('2026-10-08', 13, 'interest'),
    receive('2026-10-09', 1000, 'family'),
    receive('2026-10-10', 910, 'income'),
  ];

  it('only cashback and refunds lower actually spent; the rest is money in', () => {
    expect(totals(entries, [])).toMatchObject({
      spentPaise: rupees(1000),
      gotBackPaise: rupees(150),
      actuallySpentPaise: rupees(850),
      incomePaise: rupees(96072 + 13 + 1000 + 910),
    });
    const day = dayTotals(entries, '2026-10');
    expect(day.get('2026-10-07')?.gotBackPaise).toBe(0);
    expect(day.get('2026-10-03')?.gotBackPaise).toBe(rupees(100));
  });

  it('adds up money in per kind, largest first', () => {
    expect(moneyInByType([...entries, receive('2026-10-20', 2, 'cashback')])).toEqual([
      { type: 'salary', amountPaise: rupees(96072), count: 1 },
      { type: 'family', amountPaise: rupees(1000), count: 1 },
      { type: 'income', amountPaise: rupees(910), count: 1 },
      { type: 'cashback', amountPaise: rupees(102), count: 2 },
      { type: 'refund', amountPaise: rupees(50), count: 1 },
      { type: 'interest', amountPaise: rupees(13), count: 1 },
    ]);
  });
});
