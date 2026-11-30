import { describe, expect, it } from 'vitest';
import { parseNotes, type Draft } from './notesImport';

/** Made-up notes in the same shape people keep them. */
const NOTES = `
MARCH EXPENSES :
D=Debit
C=credit
CB = CashBack
UK - Unknown

01-03-2026
120 - eggs - D
2.5 - CB - C
40-Tiffin - D

03
60-curd-d
55+40+30 = 125- veggies - D
2 apay - Cb - C
1500 - Fuel - CC - D
300-doctor OP fee-d
0.31 - interest - c
0.12 - interest - D
45000 - salary - C
1000 - sent to ravi - D
500 - ravi sent back - C
250 - Lugguage bag - refund - CB - C
1200 - Credit card repayment - D
800 - slice repay - D
400 - apay later repay - D
20000 - savings - CUB bank - No C/D
100 - sent to amazon pay wallet - so no credit/debit
500 - apay wallet - D
500 - Apay wallet - C
3000 - Car savings - C
70 - UK - D
29 - game purchase
4900-d
340-C
Total debit : 1,00,000.00

April 1 :
199 - netflix - D
`;

const byTitle = (drafts: Draft[], title: string) => drafts.find((d) => d.title === title);

describe('parseNotes', () => {
  const { drafts, skipped } = parseNotes(NOTES, 2025);

  it('reads dates from full dates, day lines and month names', () => {
    expect(byTitle(drafts, 'Eggs')?.date).toBe('2026-03-01');
    expect(byTitle(drafts, 'Curd')?.date).toBe('2026-03-03');
    // "April 1 :" keeps the year of the last full date.
    expect(byTitle(drafts, 'Netflix')?.date).toBe('2026-04-01');
  });

  it('skips the legend and totals, and reports them', () => {
    expect(skipped.map((s) => s.raw)).toEqual([
      'D=Debit',
      'C=credit',
      'CB = CashBack',
      'UK - Unknown',
      'Total debit : 1,00,000.00',
    ]);
  });

  it('reads amounts with decimals and sums', () => {
    expect(byTitle(drafts, 'Veggies')?.amountPaise).toBe(12500);
    expect(drafts.find((d) => d.raw.startsWith('2.5'))?.amountPaise).toBe(250);
  });

  it('turns D lines into spending with a tag, and CC into the credit card', () => {
    expect(byTitle(drafts, 'Eggs')?.target).toEqual({
      kind: 'spent',
      tag: 'Groceries',
      account: 'bank',
    });
    expect(byTitle(drafts, 'Tiffin')?.target).toMatchObject({ tag: 'Food' });
    expect(byTitle(drafts, 'Fuel')?.target).toEqual({
      kind: 'spent',
      tag: 'Travel',
      account: 'card',
    });
    expect(byTitle(drafts, 'Doctor OP fee')?.target).toMatchObject({ tag: 'Personal' });
    expect(byTitle(drafts, 'Sent to ravi')?.target).toMatchObject({ tag: 'Family & friends' });
    expect(drafts.find((d) => d.raw.startsWith('70 - UK'))).toMatchObject({
      title: '',
      target: { tag: 'Unknown' },
      check: null,
    });
  });

  it('turns C lines into the right kind of money in', () => {
    const kind = (raw: string) => {
      const d = drafts.find((x) => x.raw.startsWith(raw));
      return d?.target.kind === 'received' ? [d.target.receivedType, d.target.account] : null;
    };
    expect(kind('2.5 - CB')).toEqual(['cashback', 'bank']);
    expect(kind('2 apay')).toEqual(['cashback', 'wallet']);
    expect(kind('0.31 - interest')).toEqual(['interest', 'bank']);
    expect(kind('45000 - salary')).toEqual(['salary', 'bank']);
    expect(kind('500 - ravi sent back')).toEqual(['family', 'bank']);
    expect(kind('250 - Lugguage bag')).toEqual(['refund', 'bank']);
  });

  it('reads interest marked D as interest received, and says so', () => {
    const d = drafts.find((x) => x.raw.startsWith('0.12'));
    expect(d?.target).toMatchObject({ kind: 'received', receivedType: 'interest' });
    expect(d?.check).toMatch(/Interest marked D/);
  });

  it('turns repayments, savings and No C/D lines into transfers', () => {
    const move = (raw: string) => {
      const d = drafts.find((x) => x.raw.startsWith(raw));
      return d?.target.kind === 'transfer' ? [d.target.from, d.target.to] : null;
    };
    expect(move('1200 - Credit card repayment')).toEqual(['bank', 'card']);
    expect(move('800 - slice repay')).toEqual(['bank', 'slice']);
    expect(move('400 - apay later repay')).toEqual(['bank', 'payLater']);
    expect(move('20000 - savings - CUB')).toEqual(['bank', 'cub']);
    expect(move('100 - sent to amazon pay wallet')).toEqual(['bank', 'wallet']);
    expect(drafts.find((d) => d.raw.startsWith('3000 - Car savings'))).toMatchObject({
      target: { kind: 'transfer', from: 'savings', to: 'bank' },
      savingsName: 'Car savings',
    });
  });

  it('reads a D and a C of the same thing on the same day as one move', () => {
    const wallet = drafts.filter((d) => /apay wallet/i.test(d.raw));
    expect(wallet).toHaveLength(1);
    expect(wallet[0]?.target).toEqual({ kind: 'transfer', from: 'bank', to: 'wallet' });
  });

  it('marks lines that need a second look', () => {
    expect(byTitle(drafts, 'Game purchase')).toMatchObject({
      target: { kind: 'spent', tag: 'Fun' },
      check: 'No D or C: read as spending.',
    });
    expect(drafts.find((d) => d.raw === '4900-d')).toMatchObject({
      title: '',
      target: { tag: 'Unknown' },
      check: 'Tag guessed as Unknown.',
    });
    expect(drafts.find((d) => d.raw === '340-C')).toMatchObject({
      target: { kind: 'received', receivedType: 'income' },
      check: 'What kind of money in was this?',
    });
  });

  it('keeps the order of the notes', () => {
    const dates = drafts.map((d) => d.date);
    expect([...dates].sort()).toEqual(dates);
  });

  it('refuses amount lines before any date, and impossible dates', () => {
    expect(parseNotes('100 - tea - D', 2026).skipped[0]?.reason).toBe('No date above this line');
    expect(parseNotes('February\n30\n100 - tea - D', 2026).skipped[0]?.reason).toBe(
      'The date above isn’t a real date',
    );
  });
});
