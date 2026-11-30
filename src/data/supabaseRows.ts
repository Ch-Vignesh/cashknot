import { DEFAULT_SETTINGS, SETTINGS_ID } from '../db/defaults';
import type {
  Account,
  AccountType,
  Entry,
  EntryTemplate,
  ReceivedType,
  RepeatFrequency,
  RepeatRule,
  Settings,
  Tag,
  WeekStartsOn,
} from '../domain/types';

/**
 * Rows of the five Supabase tables (supabase/migrations/0001_init.sql) and
 * the conversions to and from the app's records. Every row lists every column,
 * so a bulk upsert never leaves a column to its default by accident.
 */

export interface AccountRow {
  id: string;
  user_id: string;
  name: string;
  type: AccountType;
  is_savings: boolean;
  color: string;
  archived: boolean;
  sort_order: number;
}

export interface TagRow {
  id: string;
  user_id: string;
  name: string;
  color: string;
  is_system: boolean;
  archived: boolean;
  sort_order: number;
}

/** The entry columns a repeat rule's template keeps, as stored in its jsonb. */
export interface TemplateJson {
  kind: Entry['kind'];
  amount_paise: number;
  title: string;
  account_id: string | null;
  via: string | null;
  received_type: ReceivedType | null;
  from_account_id: string | null;
  to_account_id: string | null;
  tag_ids: string[];
}

export interface EntryRow extends TemplateJson {
  id: string;
  user_id: string;
  date: string;
  repeat_rule_id: string | null;
  period_key: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface RepeatRuleRow {
  id: string;
  user_id: string;
  template: TemplateJson;
  frequency: RepeatFrequency;
  day_of_month: number;
  month: number | null;
  start_date: string;
  end_date: string | null;
  paused: boolean;
}

export interface SettingsRow {
  user_id: string;
  currency: 'INR';
  number_format: 'en-IN';
  monthly_budget_paise: number | null;
  week_starts_on: number;
  payment_apps: string[];
  last_used_account_id: string | null;
  shortcuts_enabled: boolean;
  onboarded: boolean;
  last_backup_at: string | null;
}

/** Postgres sends "2026-11-30T14:05:00.123+00:00"; the app compares ISO strings ending in Z. */
function iso(value: string): string;
function iso(value: string | null): string | null;
function iso(value: string | null): string | null {
  if (value === null) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Date(time).toISOString();
}

/** Postgres bigint may arrive as a string from some clients. */
const num = (value: number | string): number => (typeof value === 'string' ? Number(value) : value);

const blankToNull = (value: string | null | undefined) => (value ? value : null);

// ---------- Accounts and tags ----------

export const accountToRow = (a: Account, userId: string): AccountRow => ({
  id: a.id,
  user_id: userId,
  name: a.name,
  type: a.type,
  is_savings: a.type === 'bank' && a.isSavings,
  color: a.color,
  archived: a.archived,
  sort_order: a.sortOrder,
});

export const accountFromRow = (r: AccountRow): Account => ({
  id: r.id,
  name: r.name,
  type: r.type,
  isSavings: r.is_savings,
  color: r.color,
  archived: r.archived,
  sortOrder: r.sort_order,
});

export const tagToRow = (t: Tag, userId: string): TagRow => ({
  id: t.id,
  user_id: userId,
  name: t.name,
  color: t.color,
  is_system: t.isSystem,
  archived: t.isSystem ? false : t.archived,
  sort_order: t.sortOrder,
});

export const tagFromRow = (r: TagRow): Tag => ({
  id: r.id,
  name: r.name,
  color: r.color,
  isSystem: r.is_system,
  archived: r.archived,
  sortOrder: r.sort_order,
});

// ---------- Entries and templates ----------

/** The fields an entry and a template share, in the shape the table's check constraint wants. */
function entryFields(e: Entry | EntryTemplate): TemplateJson {
  const base = { kind: e.kind, amount_paise: e.amountPaise, title: e.title ?? '' };
  if (e.kind === 'spent') {
    return {
      ...base,
      account_id: e.accountId,
      via: blankToNull(e.via),
      received_type: null,
      from_account_id: null,
      to_account_id: null,
      tag_ids: [...e.tagIds],
    };
  }
  if (e.kind === 'received') {
    return {
      ...base,
      account_id: e.accountId,
      via: blankToNull(e.via),
      received_type: e.receivedType,
      from_account_id: null,
      to_account_id: null,
      tag_ids: [],
    };
  }
  return {
    ...base,
    account_id: null,
    via: null,
    received_type: null,
    from_account_id: e.fromAccountId,
    to_account_id: e.toAccountId,
    tag_ids: [],
  };
}

function templateFromJson(j: TemplateJson): EntryTemplate {
  const base = { amountPaise: num(j.amount_paise), title: j.title ?? '' };
  if (j.kind === 'spent') {
    return {
      ...base,
      kind: 'spent',
      accountId: j.account_id ?? '',
      via: j.via ?? null,
      tagIds: j.tag_ids ?? [],
    };
  }
  if (j.kind === 'received') {
    return {
      ...base,
      kind: 'received',
      receivedType: j.received_type ?? 'income',
      accountId: j.account_id ?? '',
      via: j.via ?? null,
    };
  }
  return {
    ...base,
    kind: 'transfer',
    fromAccountId: j.from_account_id ?? '',
    toAccountId: j.to_account_id ?? '',
  };
}

export const entryToRow = (e: Entry, userId: string): EntryRow => ({
  ...entryFields(e),
  id: e.id,
  user_id: userId,
  date: e.date,
  repeat_rule_id: e.repeatRuleId,
  period_key: e.repeatRuleId ? e.periodKey : null,
  created_at: e.createdAt,
  updated_at: e.updatedAt,
  deleted_at: e.deletedAt,
});

export function entryFromRow(r: EntryRow): Entry {
  const meta = {
    id: r.id,
    date: r.date,
    repeatRuleId: r.repeat_rule_id,
    periodKey: r.period_key,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    deletedAt: iso(r.deleted_at),
  };
  return { ...templateFromJson(r), ...meta } as Entry;
}

export const ruleToRow = (r: RepeatRule, userId: string): RepeatRuleRow => ({
  id: r.id,
  user_id: userId,
  template: entryFields(r.template),
  frequency: r.frequency,
  day_of_month: r.dayOfMonth,
  month: r.frequency === 'yearly' ? r.month : null,
  start_date: r.startDate,
  end_date: r.endDate,
  paused: r.paused,
});

export const ruleFromRow = (r: RepeatRuleRow): RepeatRule => ({
  id: r.id,
  template: templateFromJson(r.template),
  frequency: r.frequency,
  dayOfMonth: r.day_of_month,
  month: r.month,
  startDate: r.start_date,
  endDate: r.end_date,
  paused: r.paused,
});

// ---------- Settings ----------

export const settingsToRow = (s: Settings, userId: string): SettingsRow => ({
  user_id: userId,
  currency: 'INR',
  number_format: 'en-IN',
  monthly_budget_paise: s.monthlyBudgetPaise,
  week_starts_on: s.weekStartsOn,
  payment_apps: [...s.paymentApps],
  last_used_account_id: s.lastUsedAccountId,
  shortcuts_enabled: s.shortcutsEnabled,
  onboarded: s.onboarded,
  last_backup_at: s.lastBackupAt,
});

export function settingsFromRow(r: SettingsRow | undefined): Settings {
  if (!r) return { ...DEFAULT_SETTINGS };
  return {
    id: SETTINGS_ID,
    currency: 'INR',
    numberFormat: 'en-IN',
    monthlyBudgetPaise: r.monthly_budget_paise === null ? null : num(r.monthly_budget_paise),
    weekStartsOn: r.week_starts_on as WeekStartsOn,
    paymentApps: r.payment_apps ?? [...DEFAULT_SETTINGS.paymentApps],
    lastUsedAccountId: r.last_used_account_id,
    lastBackupAt: iso(r.last_backup_at),
    shortcutsEnabled: r.shortcuts_enabled,
    onboarded: r.onboarded,
  };
}
