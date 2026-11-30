import type { Entry, EntryTemplate, RepeatRule, Settings, Tag } from '../domain/types';
import type { Snapshot } from './backend';

/**
 * Fits data from elsewhere (a backup, the sample month, this browser's data)
 * to a Supabase account before it's saved there:
 *
 * - Ids that aren't UUIDs (the browser's default tags are `food`, `unknown`…)
 *   get fresh UUIDs, because the database's id columns are uuid.
 * - The incoming Unknown tag becomes the account's own Unknown tag; there can
 *   only be one per account.
 * - Tags with the same name as one of the account's tags, and accounts with
 *   the same name and type, become the account's own (its version wins), so
 *   nothing is duplicated.
 * - Every reference (entry accounts and tags, repeat rules, last used account)
 *   follows the new ids.
 *
 * Pure: the result is a new snapshot; nothing is changed in place.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: string): boolean => UUID.test(value);

const nameKey = (name: string) => name.trim().toLocaleLowerCase('en-IN');

export function remapForAccount(
  incoming: Snapshot,
  current: Snapshot,
  newId: () => string = () => crypto.randomUUID(),
): Snapshot {
  // ---- Tags ----
  const tagIds = new Map<string, string>();
  const claimedTags = new Set<string>();
  const currentTagIds = new Set(current.tags.map((t) => t.id));
  const currentSystem = current.tags.find((t) => t.isSystem);
  const currentTagsByName = new Map<string, Tag>();
  for (const tag of current.tags) {
    if (!tag.isSystem && !currentTagsByName.has(nameKey(tag.name))) {
      currentTagsByName.set(nameKey(tag.name), tag);
    }
  }

  let systemSeen = false;
  const tags: Tag[] = [];
  for (const tag of incoming.tags) {
    const isSystem = tag.isSystem && !systemSeen;
    if (isSystem) systemSeen = true;

    // A tag matched by name (or Unknown) is the account's own: its version wins.
    let target: string;
    let own: Tag | undefined;
    if (isSystem && currentSystem) {
      target = currentSystem.id;
      own = currentSystem;
    } else if (currentTagIds.has(tag.id) && !claimedTags.has(tag.id)) {
      target = tag.id;
    } else {
      const sameName = isSystem ? undefined : currentTagsByName.get(nameKey(tag.name));
      if (sameName && !claimedTags.has(sameName.id)) {
        target = sameName.id;
        own = sameName;
      } else if (isUuid(tag.id) && !claimedTags.has(tag.id)) target = tag.id;
      else target = newId();
    }
    claimedTags.add(target);
    tagIds.set(tag.id, target);
    tags.push(
      own
        ? { ...own }
        : { ...tag, id: target, isSystem, archived: isSystem ? false : tag.archived },
    );
  }

  // The account keeps its Unknown tag even when the incoming data has none.
  if (!systemSeen && currentSystem) {
    tags.push({ ...currentSystem });
    tagIds.set(currentSystem.id, currentSystem.id);
  }

  // ---- Accounts ----
  const accountIds = new Map<string, string>();
  const claimedAccounts = new Set<string>();
  const currentAccountIds = new Set(current.accounts.map((a) => a.id));
  const accounts = incoming.accounts.map((account) => {
    let target: string;
    let own: (typeof current.accounts)[number] | undefined;
    if (currentAccountIds.has(account.id) && !claimedAccounts.has(account.id)) {
      target = account.id;
    } else {
      own = current.accounts.find(
        (a) =>
          a.type === account.type &&
          nameKey(a.name) === nameKey(account.name) &&
          !claimedAccounts.has(a.id),
      );
      if (own) target = own.id;
      else if (isUuid(account.id) && !claimedAccounts.has(account.id)) target = account.id;
      else target = newId();
    }
    claimedAccounts.add(target);
    accountIds.set(account.id, target);
    return own ? { ...own } : { ...account, id: target };
  });

  // ---- Repeat rules and entries: only non-UUID ids change ----
  const ruleIds = new Map<string, string>();
  const freshIfNeeded = (map: Map<string, string>, id: string) => {
    let next = map.get(id);
    if (!next) {
      next = isUuid(id) ? id : newId();
      map.set(id, next);
    }
    return next;
  };
  // References to things missing from the incoming lists still need valid ids.
  const account = (id: string) => accountIds.get(id) ?? freshIfNeeded(accountIds, id);
  const tag = (id: string) => tagIds.get(id) ?? freshIfNeeded(tagIds, id);

  function mapFields<T extends Entry | EntryTemplate>(e: T): T {
    if (e.kind === 'spent') {
      return { ...e, accountId: account(e.accountId), tagIds: unique(e.tagIds.map(tag)) };
    }
    if (e.kind === 'received') return { ...e, accountId: account(e.accountId) };
    return { ...e, fromAccountId: account(e.fromAccountId), toAccountId: account(e.toAccountId) };
  }

  const repeatRules: RepeatRule[] = incoming.repeatRules.map((rule) => ({
    ...rule,
    id: freshIfNeeded(ruleIds, rule.id),
    template: mapFields(rule.template),
  }));

  const entryIds = new Map<string, string>();
  const entries: Entry[] = incoming.entries.map((entry) => ({
    ...mapFields(entry),
    id: freshIfNeeded(entryIds, entry.id),
    repeatRuleId: entry.repeatRuleId === null ? null : freshIfNeeded(ruleIds, entry.repeatRuleId),
  }));

  const settings: Settings = {
    ...incoming.settings,
    lastUsedAccountId:
      incoming.settings.lastUsedAccountId === null
        ? null
        : (accountIds.get(incoming.settings.lastUsedAccountId) ?? null),
  };

  return { accounts, tags, entries, repeatRules, settings };
}

function unique(ids: string[]): string[] {
  return [...new Set(ids)];
}
