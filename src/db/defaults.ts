import type { Account, Settings, Tag } from '../domain/types';

/** Id of the system tag used when no tag is picked. It can't be removed. */
export const UNKNOWN_TAG_ID = 'unknown';

/** Key of the single settings record. */
export const SETTINGS_ID = 'app' as const;

/**
 * Tag colors, in the same order as the tokens in styles/tokens.css. Kept as
 * data here because tag colors are stored with each tag.
 */
export const TAG_COLORS = {
  food: '#FF8A3D',
  groceries: '#FFC83D',
  travel: '#2BC48A',
  bills: '#3DB2FF',
  shopping: '#FF6FAE',
  fun: '#C6E83A',
  subscriptions: '#A08BFF',
  personal: '#E9B48A',
  unknown: '#C9C9D6',
} as const;

/** New tags and accounts take these in turn. */
export const EXTRA_COLORS = ['#5EE0D0', '#FF9F7A', '#9BB8FF', '#F5D76E'] as const;

const tag = (id: string, name: string, color: string, sortOrder: number): Tag => ({
  id,
  name,
  color,
  isSystem: id === UNKNOWN_TAG_ID,
  archived: false,
  sortOrder,
});

export const DEFAULT_TAGS: readonly Tag[] = [
  tag('food', 'Food', TAG_COLORS.food, 0),
  tag('groceries', 'Groceries', TAG_COLORS.groceries, 1),
  tag('travel', 'Travel', TAG_COLORS.travel, 2),
  tag('bills', 'Bills', TAG_COLORS.bills, 3),
  tag('shopping', 'Shopping', TAG_COLORS.shopping, 4),
  tag('fun', 'Fun', TAG_COLORS.fun, 5),
  tag('subscriptions', 'Subscriptions', TAG_COLORS.subscriptions, 6),
  tag('personal', 'Personal', TAG_COLORS.personal, 7),
  tag(UNKNOWN_TAG_ID, 'Unknown', TAG_COLORS.unknown, 8),
];

export const DEFAULT_SETTINGS: Settings = {
  id: SETTINGS_ID,
  currency: 'INR',
  numberFormat: 'en-IN',
  monthlyBudgetPaise: null,
  weekStartsOn: 0,
  paymentApps: ['Google Pay', 'PhonePe', 'Debit card', 'Net banking'],
  lastUsedAccountId: null,
  lastBackupAt: null,
  shortcutsEnabled: true,
  onboarded: false,
};

/** Suggestions for first-run setup and "Add account": common Indian banks, cards and wallets. */
export const ACCOUNT_SUGGESTIONS: ReadonlyArray<{ name: string; type: Account['type'] }> = [
  { name: 'SBI', type: 'bank' },
  { name: 'HDFC Bank', type: 'bank' },
  { name: 'ICICI Bank', type: 'bank' },
  { name: 'Axis Bank', type: 'bank' },
  { name: 'Kotak', type: 'bank' },
  { name: 'CUB', type: 'bank' },
  { name: 'Federal Bank', type: 'bank' },
  { name: 'Credit card', type: 'credit' },
  { name: 'Amazon Pay Later', type: 'paylater' },
  { name: 'Slice', type: 'paylater' },
  { name: 'Amazon Pay Wallet', type: 'wallet' },
  { name: 'Paytm Wallet', type: 'wallet' },
  { name: 'Cash', type: 'cash' },
];

/** Colors people can pick for accounts and tags: the tag palette, the extras and primary. */
export const PICKABLE_COLORS: readonly string[] = [
  ...Object.values(TAG_COLORS).filter((c) => c !== TAG_COLORS.unknown),
  ...EXTRA_COLORS,
  '#7FE3C1',
  '#3D2BE8',
];
