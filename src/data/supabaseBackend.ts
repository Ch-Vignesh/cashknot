import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import type { Backend, Snapshot } from './backend';
import { remapForAccount } from './remapIds';
import {
  accountFromRow,
  accountToRow,
  entryFromRow,
  entryToRow,
  ruleFromRow,
  ruleToRow,
  settingsFromRow,
  settingsToRow,
  tagFromRow,
  tagToRow,
  type AccountRow,
  type EntryRow,
  type RepeatRuleRow,
  type SettingsRow,
  type TagRow,
} from './supabaseRows';

/**
 * The logged-in user's data in Supabase: the source of truth, the same on
 * every device. Row level security limits every query to the user's own rows;
 * each query also filters by user_id so it can use the indexes.
 *
 * Supabase returns at most 1,000 rows per request, so reads come in pages.
 * Big writes go in chunks.
 */

const PAGE_SIZE = 1000;
const WRITE_CHUNK = 500;
const DELETE_CHUNK = 100;

type Table = 'accounts' | 'tags' | 'repeat_rules' | 'entries' | 'settings';

/** A save or load that failed, with a message people can act on. */
export class BackendError extends Error {
  readonly code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = 'BackendError';
    this.code = code;
  }
}

/** Turns a Supabase error into a plain-language one. */
export function friendlyError(
  error: PostgrestError | { message: string; code?: string },
  status = 0,
): BackendError {
  const code = error.code ?? '';
  const message = error.message ?? '';
  const offline =
    status === 0 ||
    /fetch|network|load failed|internet/i.test(message) ||
    (typeof navigator !== 'undefined' && navigator.onLine === false);
  if (offline) {
    return new BackendError(
      "You're offline, or CashKnot can't reach the server. Check your connection and try again.",
      'offline',
    );
  }
  if (status === 401 || code === 'PGRST301' || /jwt/i.test(message)) {
    return new BackendError('Your login has ended. Log out and log in again.', 'session');
  }
  if (code === '42501') {
    return new BackendError(
      "CashKnot isn't allowed to change this. Log out and log in again.",
      code,
    );
  }
  if (code === '23505') return new BackendError('That clashes with something already saved.', code);
  if (code === '23503') {
    return new BackendError('That refers to an account or repeat that no longer exists.', code);
  }
  if (code === '23514' || code === '22P02') {
    return new BackendError('Some of this data isn’t in a shape CashKnot can save.', code);
  }
  return new BackendError("Couldn't reach your data just now. Try again.", code || 'unknown');
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function createSupabaseBackend(client: SupabaseClient, userId: string): Backend {
  /** Every row of a table for this user, page by page. */
  async function selectAll<Row>(table: Table, columns = '*', order = 'id'): Promise<Row[]> {
    const rows: Row[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      let query = client.from(table).select(columns).eq('user_id', userId).order(order);
      // A unique last sort key keeps pages from overlapping.
      if (order !== 'id') query = query.order('id');
      const { data, error, status } = await query.range(from, from + PAGE_SIZE - 1);
      if (error) throw friendlyError(error, status);
      const page = (data ?? []) as Row[];
      rows.push(...page);
      if (page.length < PAGE_SIZE) return rows;
    }
  }

  async function upsert(table: Table, rows: readonly object[], onConflict = 'id'): Promise<void> {
    for (const part of chunks(rows, WRITE_CHUNK)) {
      const { error, status } = await client.from(table).upsert(part, { onConflict });
      if (error) throw friendlyError(error, status);
    }
  }

  async function remove(table: Table, ids: readonly string[]): Promise<void> {
    for (const part of chunks(ids, DELETE_CHUNK)) {
      const { error, status } = await client
        .from(table)
        .delete()
        .eq('user_id', userId)
        .in('id', part);
      if (error) throw friendlyError(error, status);
    }
  }

  return {
    label: 'Your account',
    kind: 'account',

    prepareImport: (incoming, current) => remapForAccount(incoming, current),

    async load(): Promise<Snapshot> {
      // Fail at once when the device knows it's offline, rather than after retries.
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw friendlyError({ message: 'offline' }, 0);
      }
      const [accounts, tags, rules, entries, settings] = await Promise.all([
        selectAll<AccountRow>('accounts', '*', 'sort_order'),
        selectAll<TagRow>('tags', '*', 'sort_order'),
        selectAll<RepeatRuleRow>('repeat_rules'),
        selectAll<EntryRow>('entries'),
        (async () => {
          const { data, error, status } = await client
            .from('settings')
            .select('*')
            .eq('user_id', userId)
            .limit(1);
          if (error) throw friendlyError(error, status);
          return (data?.[0] as SettingsRow | undefined) ?? undefined;
        })(),
      ]);
      return {
        accounts: accounts.map(accountFromRow),
        tags: tags.map(tagFromRow),
        repeatRules: rules.map(ruleFromRow),
        entries: entries.map(entryFromRow),
        settings: settingsFromRow(settings),
      };
    },

    async putEntries(entries) {
      await upsert(
        'entries',
        entries.map((e) => entryToRow(e, userId)),
      );
    },
    async putAccount(account) {
      await upsert('accounts', [accountToRow(account, userId)]);
    },
    async putTag(tag) {
      await upsert('tags', [tagToRow(tag, userId)]);
    },
    async putRepeatRule(rule) {
      await upsert('repeat_rules', [ruleToRow(rule, userId)]);
    },
    async putSettings(settings) {
      await upsert('settings', [settingsToRow(settings, userId)], 'user_id');
    },
    async deleteAccount(id) {
      await remove('accounts', [id]);
    },
    async deleteTag(id) {
      await remove('tags', [id]);
    },

    /**
     * Makes the account hold exactly `snapshot`. There's no transaction over
     * the REST API, so the order keeps data safe: everything new is written
     * first, and rows that aren't in the snapshot are removed only after that
     * succeeds. A failure part-way leaves old and new data, never less.
     */
    async replaceAll(snapshot) {
      const accountIds = new Set(snapshot.accounts.map((a) => a.id));
      const ruleIds = new Set(snapshot.repeatRules.map((r) => r.id));
      const missing = snapshot.entries.some((e) =>
        e.kind === 'transfer'
          ? !accountIds.has(e.fromAccountId) || !accountIds.has(e.toAccountId)
          : !accountIds.has(e.accountId),
      );
      if (missing || snapshot.entries.some((e) => e.repeatRuleId && !ruleIds.has(e.repeatRuleId))) {
        throw new BackendError(
          'Some entries refer to accounts or repeats that aren’t in this data, so nothing was changed.',
          'dangling',
        );
      }

      const [oldTags, oldAccounts, oldRules, oldEntries] = await Promise.all([
        selectAll<Pick<TagRow, 'id' | 'is_system'>>('tags', 'id,is_system'),
        selectAll<Pick<AccountRow, 'id'>>('accounts', 'id'),
        selectAll<Pick<RepeatRuleRow, 'id'>>('repeat_rules', 'id'),
        selectAll<Pick<EntryRow, 'id' | 'repeat_rule_id' | 'period_key'>>(
          'entries',
          'id,repeat_rule_id,period_key',
        ),
      ]);
      const keep = {
        tags: new Set(snapshot.tags.map((t) => t.id)),
        entries: new Set(snapshot.entries.map((e) => e.id)),
      };
      // The account always keeps an Unknown tag.
      const incomingHasSystem = snapshot.tags.some((t) => t.isSystem);
      if (!incomingHasSystem) {
        for (const t of oldTags) if (t.is_system) keep.tags.add(t.id);
      }

      // Things that would clash with the new rows go first: there's one
      // Unknown tag per account, and one entry per repeat and period.
      const clashingTags = oldTags
        .filter((t) => t.is_system && !keep.tags.has(t.id))
        .map((t) => t.id);
      const newPeriods = new Set(
        snapshot.entries
          .filter((e) => e.repeatRuleId)
          .map((e) => `${e.repeatRuleId}/${e.periodKey}`),
      );
      const clashingEntries = oldEntries
        .filter(
          (e) =>
            !keep.entries.has(e.id) &&
            e.repeat_rule_id !== null &&
            newPeriods.has(`${e.repeat_rule_id}/${e.period_key}`),
        )
        .map((e) => e.id);
      if (incomingHasSystem) await remove('tags', clashingTags);
      await remove('entries', clashingEntries);

      // Write everything, parents before the entries that point at them.
      await upsert(
        'accounts',
        snapshot.accounts.map((a) => accountToRow(a, userId)),
      );
      await upsert(
        'tags',
        snapshot.tags.map((t) => tagToRow(t, userId)),
      );
      await upsert(
        'repeat_rules',
        snapshot.repeatRules.map((r) => ruleToRow(r, userId)),
      );
      await upsert(
        'entries',
        snapshot.entries.map((e) => entryToRow(e, userId)),
      );
      await upsert('settings', [settingsToRow(snapshot.settings, userId)], 'user_id');

      // Then remove what the snapshot doesn't have, children first.
      const gone = (rows: { id: string }[], ids: Set<string>) =>
        rows.map((r) => r.id).filter((id) => !ids.has(id));
      await remove(
        'entries',
        gone(oldEntries, keep.entries).filter((id) => !clashingEntries.includes(id)),
      );
      await remove('repeat_rules', gone(oldRules, ruleIds));
      await remove('accounts', gone(oldAccounts, accountIds));
      await remove(
        'tags',
        gone(oldTags, keep.tags).filter((id) => !clashingTags.includes(id)),
      );
    },
  };
}
