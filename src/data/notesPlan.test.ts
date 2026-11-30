import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, DEFAULT_TAGS } from '../db/defaults';
import { parseNotes } from '../domain/notesImport';
import type { Snapshot } from './backend';
import { defaultAccountNames, isAlreadySaved, planImport, type PlanRow } from './notesPlan';

const current: Snapshot = {
  accounts: [
    {
      id: 'a-card',
      name: 'SBI Cashback CC',
      type: 'credit',
      isSavings: false,
      color: '#3DB2FF',
      archived: false,
      sortOrder: 0,
    },
    {
      id: 'a-fed',
      name: 'Federal Bank',
      type: 'bank',
      isSavings: false,
      color: '#2BC48A',
      archived: false,
      sortOrder: 1,
    },
  ],
  tags: [...DEFAULT_TAGS],
  entries: [],
  repeatRules: [],
  settings: DEFAULT_SETTINGS,
};

const NOTES = `01-03-2026
120 - eggs - D
1500 - Fuel - CC - D
1000 - sent to ravi - D
0.31 - interest - C
20000 - savings - fed bank - No C/D
3000 - Car savings - C`;

const rows = (): PlanRow[] =>
  parseNotes(NOTES, 2026).drafts.map((draft) => ({ draft, target: draft.target, include: true }));

let n = 0;
const ids = () => `id-${++n}`;

describe('planImport', () => {
  it('uses the person’s own credit card by default', () => {
    expect(defaultAccountNames(current)).toEqual({
      bank: 'Bank',
      card: 'SBI Cashback CC',
      wallet: 'Amazon Pay Wallet',
    });
  });

  it('reuses accounts by name, adds missing ones, and marks savings accounts', () => {
    const plan = planImport(rows(), current, defaultAccountNames(current), new Date(0), ids);
    expect(plan.newAccountNames).toEqual(['Bank', 'Car savings']);
    const fed = plan.accounts.find((a) => a.id === 'a-fed');
    expect(fed).toMatchObject({ isSavings: true });

    const byTitle = (t: string) => plan.entries.find((e) => e.title === t)!;
    const bank = plan.accounts.find((a) => a.name === 'Bank')!;
    expect(byTitle('Eggs')).toMatchObject({
      kind: 'spent',
      accountId: bank.id,
      tagIds: ['groceries'],
    });
    expect(byTitle('Fuel')).toMatchObject({ accountId: 'a-card', tagIds: ['travel'] });
    expect(byTitle('Interest')).toMatchObject({ kind: 'received', receivedType: 'interest' });
    expect(byTitle('Savings - fed bank')).toMatchObject({
      kind: 'transfer',
      fromAccountId: bank.id,
      toAccountId: 'a-fed',
    });
    const car = plan.accounts.find((a) => a.name === 'Car savings')!;
    expect(car).toMatchObject({ type: 'bank', isSavings: true });
    expect(byTitle('Car savings')).toMatchObject({ fromAccountId: car.id, toAccountId: bank.id });
  });

  it('adds the Family & friends tag once, and keeps the notes’ order', () => {
    const plan = planImport(rows(), current, defaultAccountNames(current), new Date(0), ids);
    expect(plan.tags.map((t) => t.name)).toEqual(['Family & friends']);
    expect(plan.entries.find((e) => e.title === 'Sent to ravi')).toMatchObject({
      tagIds: [plan.tags[0]!.id],
    });
    const stamps = plan.entries.map((e) => e.createdAt);
    expect([...stamps].sort()).toEqual(stamps);
  });

  it('leaves out unticked rows and spots ones already saved', () => {
    const list = rows();
    list[0] = { ...list[0]!, include: false };
    const plan = planImport(list, current, defaultAccountNames(current), new Date(0), ids);
    expect(plan.entries.find((e) => e.title === 'Eggs')).toBeUndefined();

    const saved: Snapshot = { ...current, entries: plan.entries };
    const fuel = list.find((r) => r.draft.title === 'Fuel')!;
    expect(isAlreadySaved(fuel.draft, fuel.target, saved)).toBe(true);
    expect(isAlreadySaved(list[0]!.draft, list[0]!.target, saved)).toBe(false);
  });
});
