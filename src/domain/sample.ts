/**
 * The shared sample data: the owner's November 2026, as shown on the design
 * canvas, plus June–October so comparisons and the 6-month chart have
 * history. Every figure in the spec's "Calculation rules" is checked against
 * this data in calc.test.ts. The app can also load it as sample data.
 *
 * "Today" is 11 November 2026 and the monthly budget is ₹30,000.
 *
 * Actually spent per month: Jun ₹24,300 · Jul ₹26,900 · Aug ₹22,150 ·
 * Sep ₹29,400 · Oct ₹27,840 (1–11 Oct ₹12,310) · Nov so far ₹10,559.
 */
import { DEFAULT_SETTINGS, DEFAULT_TAGS } from '../db/defaults';
import type {
  Account,
  Entry,
  IsoTimestamp,
  LocalDate,
  ReceivedEntry,
  ReceivedType,
  RepeatRule,
  Settings,
  SpentEntry,
  Tag,
  TransferEntry,
} from './types';

export const SAMPLE_TODAY: LocalDate = '2026-11-11';
export const SAMPLE_BUDGET_PAISE = 3_000_000;

// ---------------------------------------------------------------------------
// Accounts, tags, settings
// ---------------------------------------------------------------------------

const account = (
  id: string,
  name: string,
  type: Account['type'],
  color: string,
  sortOrder: number,
  isSavings = false,
): Account => ({ id, name, type, isSavings, color, archived: false, sortOrder });

export const SAMPLE_ACCOUNTS: readonly Account[] = [
  account('sbi', 'SBI', 'bank', '#FF8A3D', 0),
  account('cub', 'CUB', 'bank', '#3DB2FF', 1),
  account('federal', 'Federal Bank', 'bank', '#7FE3C1', 2, true),
  account('credit-card', 'Credit card', 'credit', '#3D2BE8', 3),
  account('amazon-pay-later', 'Amazon Pay Later', 'paylater', '#2BC48A', 4),
  account('slice', 'Slice', 'paylater', '#FF6FAE', 5),
  account('amazon-pay-wallet', 'Amazon Pay Wallet', 'wallet', '#FFC83D', 6),
  account('cash', 'Cash', 'cash', '#C6E83A', 7),
];

export const SAMPLE_TAGS: readonly Tag[] = DEFAULT_TAGS;

export function sampleSettings(): Settings {
  return {
    ...DEFAULT_SETTINGS,
    monthlyBudgetPaise: SAMPLE_BUDGET_PAISE,
    lastUsedAccountId: 'credit-card',
  };
}

// ---------------------------------------------------------------------------
// Repeat rules: all started on 1 June 2026, when the owner began logging
// ---------------------------------------------------------------------------

const RULES_START: LocalDate = '2026-06-01';

export const SAMPLE_REPEAT_RULES: readonly RepeatRule[] = [
  {
    id: 'netflix',
    template: {
      kind: 'spent',
      amountPaise: 19_900,
      title: 'Netflix',
      accountId: 'credit-card',
      via: null,
      tagIds: ['subscriptions'],
    },
    frequency: 'monthly',
    dayOfMonth: 14,
    month: null,
    startDate: RULES_START,
    endDate: null,
    paused: false,
  },
  {
    id: 'spotify',
    template: {
      kind: 'spent',
      amountPaise: 11_900,
      title: 'Spotify',
      accountId: 'credit-card',
      via: null,
      tagIds: ['subscriptions'],
    },
    frequency: 'monthly',
    dayOfMonth: 3,
    month: null,
    startDate: RULES_START,
    endDate: null,
    paused: false,
  },
  {
    // First occurrence is 22 Nov 2026, so nothing exists for it yet.
    id: 'amazon-prime',
    template: {
      kind: 'spent',
      amountPaise: 149_900,
      title: 'Amazon Prime',
      accountId: 'credit-card',
      via: null,
      tagIds: ['subscriptions'],
    },
    frequency: 'yearly',
    dayOfMonth: 22,
    month: 11,
    startDate: RULES_START,
    endDate: null,
    paused: false,
  },
  {
    id: 'monthly-savings',
    template: {
      kind: 'transfer',
      amountPaise: 500_000,
      title: 'Monthly savings',
      fromAccountId: 'sbi',
      toAccountId: 'federal',
    },
    frequency: 'monthly',
    dayOfMonth: 1,
    month: null,
    startDate: RULES_START,
    endDate: null,
    paused: false,
  },
];

// ---------------------------------------------------------------------------
// Entry builders (amounts in whole rupees, stored as paise)
// ---------------------------------------------------------------------------

const stamp = (date: LocalDate): IsoTimestamp => `${date}T06:30:00.000Z`;

function spent(
  id: string,
  date: LocalDate,
  title: string,
  rupees: number,
  accountId: string,
  tagId: string,
  via: string | null = null,
): SpentEntry {
  return {
    id,
    kind: 'spent',
    amountPaise: rupees * 100,
    title,
    date,
    accountId,
    via,
    tagIds: [tagId],
    repeatRuleId: null,
    periodKey: null,
    createdAt: stamp(date),
    updatedAt: stamp(date),
    deletedAt: null,
  };
}

function received(
  id: string,
  date: LocalDate,
  title: string,
  rupees: number,
  accountId: string,
  receivedType: ReceivedType,
): ReceivedEntry {
  return {
    id,
    kind: 'received',
    receivedType,
    amountPaise: rupees * 100,
    title,
    date,
    accountId,
    via: null,
    repeatRuleId: null,
    periodKey: null,
    createdAt: stamp(date),
    updatedAt: stamp(date),
    deletedAt: null,
  };
}

function transfer(
  id: string,
  date: LocalDate,
  title: string,
  rupees: number,
  fromAccountId: string,
  toAccountId: string,
): TransferEntry {
  return {
    id,
    kind: 'transfer',
    amountPaise: rupees * 100,
    title,
    date,
    fromAccountId,
    toAccountId,
    repeatRuleId: null,
    periodKey: null,
    createdAt: stamp(date),
    updatedAt: stamp(date),
    deletedAt: null,
  };
}

/** The entry a repeat rule created on `date` for the period `periodKey`. */
function fromRule(ruleId: string, date: LocalDate, periodKey: string): Entry {
  const rule = SAMPLE_REPEAT_RULES.find((r) => r.id === ruleId);
  if (!rule) throw new Error(`No sample rule ${ruleId}`);
  return {
    ...rule.template,
    id: `${ruleId}-${periodKey}`,
    date,
    repeatRuleId: ruleId,
    periodKey,
    createdAt: stamp(date),
    updatedAt: stamp(date),
    deletedAt: null,
  };
}

/** Savings on the 1st, Spotify on the 3rd and Netflix on the 14th, for each month. */
function ruleEntries(month: string, { netflix }: { netflix: boolean }): Entry[] {
  const list = [
    fromRule('monthly-savings', `${month}-01`, month),
    fromRule('spotify', `${month}-03`, month),
  ];
  if (netflix) list.push(fromRule('netflix', `${month}-14`, month));
  return list;
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------

/** November 2026, exactly as the design canvas. 5 Nov has nothing logged. */
const NOVEMBER: Entry[] = [
  spent('nov-01-dmart', '2026-11-01', 'D-Mart', 1240, 'sbi', 'groceries', 'Debit card'),
  spent('nov-02-swiggy', '2026-11-02', 'Swiggy', 380, 'credit-card', 'food'),
  spent('nov-02-petrol', '2026-11-02', 'Petrol', 1000, 'sbi', 'travel', 'Google Pay'),
  spent('nov-03-chai', '2026-11-03', 'Chai', 40, 'cash', 'food'),
  spent('nov-04-movie', '2026-11-04', 'Movie tickets', 620, 'amazon-pay-later', 'fun'),
  spent('nov-06-electricity', '2026-11-06', 'Electricity bill', 1860, 'cub', 'bills', 'PhonePe'),
  spent('nov-07-myntra', '2026-11-07', 'Myntra', 2499, 'credit-card', 'shopping'),
  received('nov-07-cashback', '2026-11-07', 'Card cashback', 120, 'credit-card', 'cashback'),
  spent('nov-08-lunch', '2026-11-08', 'Lunch with friends', 950, 'slice', 'food'),
  spent('nov-08-cash', '2026-11-08', 'Cash spent', 500, 'cash', 'unknown'),
  spent('nov-09-zepto', '2026-11-09', 'Zepto', 860, 'amazon-pay-wallet', 'groceries'),
  spent('nov-09-haircut', '2026-11-09', 'Haircut', 300, 'cub', 'personal', 'Google Pay'),
  received('nov-09-refund', '2026-11-09', 'Amazon refund', 349, 'amazon-pay-wallet', 'refund'),
  spent('nov-10-uber', '2026-11-10', 'Uber', 260, 'sbi', 'travel', 'PhonePe'),
  transfer('nov-10-card-bill', '2026-11-10', 'Credit card bill', 8400, 'sbi', 'credit-card'),
  spent('nov-11-swiggy', '2026-11-11', 'Swiggy', 340, 'credit-card', 'food'),
  spent('nov-11-metro', '2026-11-11', 'Metro', 60, 'sbi', 'travel', 'Google Pay'),
  // Savings on the 1st and Spotify on the 3rd; Netflix isn't due until the 14th.
  ...ruleEntries('2026-11', { netflix: false }),
];

/** October 2026: 1–11 Oct ₹12,310 actually spent, the whole month ₹27,840. */
const OCTOBER: Entry[] = [
  // 1–11 Oct: ₹12,468 spent − ₹158 cashback = ₹12,310 (Spotify ₹119 included).
  spent('oct-01-bigbazaar', '2026-10-01', 'Big Bazaar', 2150, 'sbi', 'groceries', 'Debit card'),
  spent('oct-02-uber', '2026-10-02', 'Uber', 310, 'sbi', 'travel', 'PhonePe'),
  spent('oct-04-swiggy', '2026-10-04', 'Swiggy', 450, 'credit-card', 'food'),
  spent('oct-05-electricity', '2026-10-05', 'Electricity bill', 1920, 'cub', 'bills', 'PhonePe'),
  spent('oct-06-petrol', '2026-10-06', 'Petrol', 1000, 'sbi', 'travel', 'Google Pay'),
  received('oct-07-cashback', '2026-10-07', 'Card cashback', 158, 'credit-card', 'cashback'),
  spent('oct-08-amazon', '2026-10-08', 'Amazon', 3299, 'credit-card', 'shopping'),
  spent('oct-09-dinner', '2026-10-09', 'Dinner out', 1280, 'slice', 'food'),
  spent('oct-10-zepto', '2026-10-10', 'Zepto', 940, 'amazon-pay-wallet', 'groceries'),
  spent('oct-11-movie', '2026-10-11', 'Movie tickets', 700, 'amazon-pay-later', 'fun'),
  spent('oct-11-haircut', '2026-10-11', 'Haircut', 300, 'cub', 'personal', 'Google Pay'),
  // 12–31 Oct: ₹15,927 spent − ₹397 refund = ₹15,530 (Netflix ₹199 included).
  spent('oct-12-swiggy', '2026-10-12', 'Swiggy', 520, 'credit-card', 'food'),
  spent('oct-13-metro', '2026-10-13', 'Metro card recharge', 500, 'sbi', 'travel', 'Google Pay'),
  spent('oct-15-myntra', '2026-10-15', 'Myntra', 2799, 'credit-card', 'shopping'),
  spent('oct-16-dmart', '2026-10-16', 'D-Mart', 1860, 'sbi', 'groceries', 'Debit card'),
  spent('oct-18-gifts', '2026-10-18', 'Gifts', 3500, 'slice', 'shopping'),
  spent('oct-20-phone', '2026-10-20', 'Phone bill', 799, 'credit-card', 'bills'),
  spent('oct-22-lunch', '2026-10-22', 'Lunch with friends', 1150, 'slice', 'food'),
  spent('oct-24-petrol', '2026-10-24', 'Petrol', 1000, 'sbi', 'travel', 'Google Pay'),
  spent('oct-25-zepto', '2026-10-25', 'Zepto', 1240, 'amazon-pay-wallet', 'groceries'),
  spent('oct-27-concert', '2026-10-27', 'Concert', 1500, 'amazon-pay-later', 'fun'),
  spent('oct-28-doctor', '2026-10-28', 'Doctor visit', 800, 'cash', 'personal'),
  received('oct-29-refund', '2026-10-29', 'Amazon refund', 397, 'amazon-pay-wallet', 'refund'),
  spent('oct-30-chai', '2026-10-30', 'Chai', 60, 'cash', 'food'),
  transfer('oct-30-card-bill', '2026-10-30', 'Credit card bill', 9200, 'sbi', 'credit-card'),
  ...ruleEntries('2026-10', { netflix: true }),
];

/** September 2026: ₹29,400 actually spent. */
const SEPTEMBER: Entry[] = [
  spent('sep-02-dmart', '2026-09-02', 'D-Mart', 2700, 'sbi', 'groceries', 'Debit card'),
  spent('sep-05-electricity', '2026-09-05', 'Electricity bill', 1980, 'cub', 'bills', 'PhonePe'),
  spent('sep-07-swiggy', '2026-09-07', 'Swiggy', 2240, 'credit-card', 'food'),
  spent('sep-10-petrol', '2026-09-10', 'Petrol', 2000, 'sbi', 'travel', 'Google Pay'),
  spent('sep-13-shoes', '2026-09-13', 'New shoes', 3499, 'credit-card', 'shopping'),
  spent('sep-15-medicines', '2026-09-15', 'Medicines', 1400, 'cash', 'personal'),
  spent('sep-18-goa', '2026-09-18', 'Goa trip', 9800, 'slice', 'travel'),
  spent('sep-22-zepto', '2026-09-22', 'Zepto', 2163, 'amazon-pay-wallet', 'groceries'),
  spent('sep-25-dinner', '2026-09-25', 'Dinner out', 1700, 'slice', 'food'),
  spent('sep-28-comedy', '2026-09-28', 'Comedy show', 1200, 'amazon-pay-later', 'fun'),
  spent('sep-30-haircut', '2026-09-30', 'Haircut', 400, 'cub', 'personal', 'Google Pay'),
  transfer('sep-29-card-bill', '2026-09-29', 'Credit card bill', 11200, 'sbi', 'credit-card'),
  ...ruleEntries('2026-09', { netflix: true }),
];

/** August 2026: ₹22,350 spent − ₹200 cashback = ₹22,150. */
const AUGUST: Entry[] = [
  spent('aug-01-dmart', '2026-08-01', 'D-Mart', 2300, 'sbi', 'groceries', 'Debit card'),
  spent('aug-05-electricity', '2026-08-05', 'Electricity bill', 2050, 'cub', 'bills', 'PhonePe'),
  spent('aug-08-swiggy', '2026-08-08', 'Swiggy', 1780, 'credit-card', 'food'),
  spent('aug-11-petrol', '2026-08-11', 'Petrol', 2000, 'sbi', 'travel', 'Google Pay'),
  spent('aug-15-sale', '2026-08-15', 'Independence Day sale', 4299, 'credit-card', 'shopping'),
  received('aug-16-cashback', '2026-08-16', 'Card cashback', 200, 'credit-card', 'cashback'),
  spent('aug-19-doctor', '2026-08-19', 'Doctor visit', 1200, 'cash', 'personal'),
  spent('aug-21-internet', '2026-08-21', 'Phone and internet bill', 2000, 'credit-card', 'bills'),
  spent('aug-23-zepto', '2026-08-23', 'Zepto', 1903, 'amazon-pay-wallet', 'groceries'),
  spent('aug-26-uber', '2026-08-26', 'Uber', 1500, 'sbi', 'travel', 'PhonePe'),
  spent('aug-29-bowling', '2026-08-29', 'Bowling', 3000, 'amazon-pay-later', 'fun'),
  transfer('aug-30-card-bill', '2026-08-30', 'Credit card bill', 8600, 'sbi', 'credit-card'),
  ...ruleEntries('2026-08', { netflix: true }),
];

/** July 2026: ₹26,900 actually spent. */
const JULY: Entry[] = [
  spent('jul-02-dmart', '2026-07-02', 'D-Mart', 2650, 'sbi', 'groceries', 'Debit card'),
  spent('jul-05-electricity', '2026-07-05', 'Electricity bill', 2340, 'cub', 'bills', 'PhonePe'),
  spent('jul-09-swiggy', '2026-07-09', 'Swiggy', 2120, 'credit-card', 'food'),
  spent('jul-12-petrol', '2026-07-12', 'Petrol', 2000, 'sbi', 'travel', 'Google Pay'),
  spent('jul-16-amazon', '2026-07-16', 'Amazon', 5499, 'credit-card', 'shopping'),
  spent('jul-20-gym', '2026-07-20', 'Gym membership', 6000, 'sbi', 'personal', 'Net banking'),
  spent('jul-24-zepto', '2026-07-24', 'Zepto', 1873, 'amazon-pay-wallet', 'groceries'),
  spent('jul-27-lunch', '2026-07-27', 'Lunch with friends', 1600, 'slice', 'food'),
  spent('jul-30-concert', '2026-07-30', 'Concert', 2500, 'amazon-pay-later', 'fun'),
  transfer('jul-30-card-bill', '2026-07-30', 'Credit card bill', 9800, 'sbi', 'credit-card'),
  ...ruleEntries('2026-07', { netflix: true }),
];

/** June 2026: ₹24,300 actually spent. */
const JUNE: Entry[] = [
  spent('jun-02-dmart', '2026-06-02', 'D-Mart', 2400, 'sbi', 'groceries', 'Debit card'),
  spent('jun-05-electricity', '2026-06-05', 'Electricity bill', 2100, 'cub', 'bills', 'PhonePe'),
  spent('jun-08-headphones', '2026-06-08', 'Headphones', 4999, 'credit-card', 'shopping'),
  spent('jun-12-swiggy', '2026-06-12', 'Swiggy', 1850, 'credit-card', 'food'),
  spent('jun-15-petrol', '2026-06-15', 'Petrol', 2000, 'sbi', 'travel', 'Google Pay'),
  spent('jun-18-trip', '2026-06-18', 'Weekend trip', 6500, 'slice', 'travel'),
  spent('jun-22-zepto', '2026-06-22', 'Zepto', 1633, 'amazon-pay-wallet', 'groceries'),
  spent('jun-25-movie', '2026-06-25', 'Movie and dinner', 2500, 'amazon-pay-later', 'fun'),
  transfer('jun-28-card-bill', '2026-06-28', 'Credit card bill', 7000, 'sbi', 'credit-card'),
  ...ruleEntries('2026-06', { netflix: true }),
];

/** Every sample entry, oldest first. */
export const SAMPLE_ENTRIES: readonly Entry[] = [
  ...JUNE,
  ...JULY,
  ...AUGUST,
  ...SEPTEMBER,
  ...OCTOBER,
  ...NOVEMBER,
].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
