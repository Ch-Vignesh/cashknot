/**
 * The five stored record types: entries, accounts, tags, repeat rules and
 * settings. Every total, chart and calendar figure is computed from these.
 *
 * This file has no React or database imports, so it can be reused unchanged in
 * the native apps later.
 */

/** A local calendar date, `YYYY-MM-DD`. Never a UTC timestamp. */
export type LocalDate = string;

/** An ISO 8601 timestamp, e.g. from `new Date().toISOString()`. */
export type IsoTimestamp = string;

/** Money as whole paise: ₹340 is stored as 34000. Never a float. */
export type Paise = number;

export type EntryKind = 'spent' | 'received' | 'transfer';

/**
 * Kinds of money in. Cashback and refunds lower "actually spent"; the rest
 * (salary, interest, money from family or friends, other income) is money in,
 * shown on its own and never subtracted from spending.
 */
export type ReceivedType = 'cashback' | 'refund' | 'salary' | 'interest' | 'family' | 'income';

interface EntryBase {
  /** `crypto.randomUUID()` */
  id: string;
  /** Integer, greater than 0. */
  amountPaise: Paise;
  /** Optional; the list shows the tag name when empty. */
  title: string;
  date: LocalDate;
  /** Set when the repeat engine created this entry. */
  repeatRuleId: string | null;
  /** `2026-11` for monthly rules, `2026` for yearly; unique per repeat rule. */
  periodKey: string | null;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
  /** Soft delete, used for Undo and so deleted repeats aren't recreated. */
  deletedAt: IsoTimestamp | null;
}

export interface SpentEntry extends EntryBase {
  kind: 'spent';
  /** Paid from. */
  accountId: string;
  /** Payment app such as Google Pay or PhonePe; only for bank accounts. */
  via: string | null;
  /** First tag is the main tag. Saved as `['unknown']` when none is picked. */
  tagIds: string[];
}

export interface ReceivedEntry extends EntryBase {
  kind: 'received';
  receivedType: ReceivedType;
  /** Received in. */
  accountId: string;
  via: string | null;
}

export interface TransferEntry extends EntryBase {
  kind: 'transfer';
  /** Must be different from `toAccountId`. */
  fromAccountId: string;
  toAccountId: string;
}

/** One spending, money in, or transfer. */
export type Entry = SpentEntry | ReceivedEntry | TransferEntry;

export type AccountType = 'bank' | 'credit' | 'paylater' | 'wallet' | 'cash';

export interface Account {
  id: string;
  /** "SBI", "Amazon Pay Wallet" */
  name: string;
  type: AccountType;
  /** Bank accounts only. Money moved in counts as saved. */
  isSavings: boolean;
  /** Hex color from the palette in tokens.css. */
  color: string;
  /** Hidden from pickers but kept for old entries. */
  archived: boolean;
  sortOrder: number;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
  /** True only for Unknown, which can't be removed. */
  isSystem: boolean;
  archived: boolean;
  sortOrder: number;
}

/** Omit that keeps a union's members apart. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** The entry a repeat rule creates: kind, amount, title, accounts, via, tags, receivedType. */
export type EntryTemplate = DistributiveOmit<
  Entry,
  'id' | 'date' | 'repeatRuleId' | 'periodKey' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

export type RepeatFrequency = 'monthly' | 'yearly';

export interface RepeatRule {
  id: string;
  template: EntryTemplate;
  frequency: RepeatFrequency;
  /** 1–31, clamped to the month's last day when needed. */
  dayOfMonth: number;
  /** 1–12, yearly rules only. */
  month: number | null;
  startDate: LocalDate;
  endDate: LocalDate | null;
  paused: boolean;
}

/** 0 = Sunday, as in the design. */
export type WeekStartsOn = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** A single record, stored under the id `app`. */
export interface Settings {
  id: 'app';
  /** Shown as ₹. v1 supports one currency. */
  currency: 'INR';
  /** `en-IN`, so ₹1,00,000 groups the Indian way. */
  numberFormat: 'en-IN';
  monthlyBudgetPaise: Paise | null;
  weekStartsOn: WeekStartsOn;
  paymentApps: string[];
  lastUsedAccountId: string | null;
  lastBackupAt: IsoTimestamp | null;
  /** Single-letter keyboard shortcuts such as N; WCAG 2.1.4 says they must be switchable off. */
  shortcutsEnabled: boolean;
  /** First-run setup finished or skipped. */
  onboarded: boolean;
}
