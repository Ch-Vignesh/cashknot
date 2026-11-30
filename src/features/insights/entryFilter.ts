import type { Entry, ReceivedType } from '../../domain/types';

/** What "Find entries" shows: a tag, a kind of money in, an account, or transfers. */
export type EntryFilter = '' | `tag:${string}` | `in:${ReceivedType}` | `acct:${string}` | 'moves';

/** The live entries that match the filter; none for the empty filter. */
export function matchFilter(entries: readonly Entry[], filter: EntryFilter): Entry[] {
  if (!filter) return [];
  const live = entries.filter((e) => e.deletedAt === null);
  if (filter === 'moves') return live.filter((e) => e.kind === 'transfer');
  const split = filter.indexOf(':');
  const kind = filter.slice(0, split);
  const value = filter.slice(split + 1);
  if (kind === 'tag') return live.filter((e) => e.kind === 'spent' && e.tagIds.includes(value));
  if (kind === 'in') {
    return live.filter((e) => e.kind === 'received' && e.receivedType === value);
  }
  return live.filter((e) =>
    e.kind === 'transfer'
      ? e.fromAccountId === value || e.toAccountId === value
      : e.accountId === value,
  );
}
