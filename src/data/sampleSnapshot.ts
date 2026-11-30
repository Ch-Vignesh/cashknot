import {
  SAMPLE_ACCOUNTS,
  SAMPLE_ENTRIES,
  SAMPLE_REPEAT_RULES,
  SAMPLE_TAGS,
  sampleSettings,
} from '../domain/sample';
import type { Entry, EntryTemplate } from '../domain/types';
import type { Snapshot } from './backend';

/**
 * The spec's November 2026 sample as a fresh snapshot, with every id swapped
 * for a new UUID so it can later be moved into Supabase like real data.
 */
export function sampleSnapshot(): Snapshot {
  const ids = new Map<string, string>();
  const id = (old: string) => {
    let next = ids.get(old);
    if (!next) {
      next = crypto.randomUUID();
      ids.set(old, next);
    }
    return next;
  };
  const optional = (old: string | null) => (old === null ? null : id(old));

  const mapEntryFields = <T extends Entry | EntryTemplate>(entry: T): T => {
    if (entry.kind === 'spent') {
      return { ...entry, accountId: id(entry.accountId), tagIds: entry.tagIds.map(id) };
    }
    if (entry.kind === 'received') return { ...entry, accountId: id(entry.accountId) };
    return { ...entry, fromAccountId: id(entry.fromAccountId), toAccountId: id(entry.toAccountId) };
  };

  const settings = sampleSettings();
  return {
    accounts: SAMPLE_ACCOUNTS.map((a) => ({ ...a, id: id(a.id) })),
    tags: SAMPLE_TAGS.map((t) => ({ ...t, id: id(t.id) })),
    repeatRules: SAMPLE_REPEAT_RULES.map((r) => ({
      ...r,
      id: id(r.id),
      template: mapEntryFields(r.template),
    })),
    entries: SAMPLE_ENTRIES.map((e) => ({
      ...mapEntryFields(e),
      id: id(e.id),
      repeatRuleId: optional(e.repeatRuleId),
    })),
    settings: {
      ...settings,
      lastUsedAccountId: optional(settings.lastUsedAccountId),
      onboarded: true,
    },
  };
}
