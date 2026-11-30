import type { AccountRole, Draft, DraftTarget } from '../domain/notesImport';
import type { Account, AccountType, Entry, Tag } from '../domain/types';
import type { Snapshot } from './backend';
import { nextColor } from './store';

/**
 * Turns checked note drafts into what gets saved: the entries, plus any
 * accounts and tags they need that the user doesn't have yet. Existing
 * accounts and tags are reused by name, so importing never duplicates them.
 */

interface RoleAccount {
  name: string;
  type: AccountType;
  isSavings: boolean;
  /** Other names the same account may already have. */
  aliases?: readonly string[];
}

export const ROLE_ACCOUNTS: Record<AccountRole, RoleAccount> = {
  bank: { name: 'Bank', type: 'bank', isSavings: false },
  card: { name: 'Credit card', type: 'credit', isSavings: false },
  wallet: { name: 'Amazon Pay Wallet', type: 'wallet', isSavings: false },
  payLater: { name: 'Amazon Pay Later', type: 'paylater', isSavings: false },
  slice: { name: 'Slice', type: 'paylater', isSavings: false },
  cub: { name: 'CUB', type: 'bank', isSavings: true, aliases: ['City Union Bank', 'CUB bank'] },
  federal: {
    name: 'Federal Bank',
    type: 'bank',
    isSavings: true,
    aliases: ['Fed bank', 'Federal'],
  },
  post: {
    name: 'India Post',
    type: 'bank',
    isSavings: true,
    aliases: ['Indian Post Office', 'Post office', 'India Post Office'],
  },
  savings: { name: 'Savings', type: 'bank', isSavings: true },
};

/** The names people can change on the import screen. */
export interface AccountNames {
  bank: string;
  card: string;
  wallet: string;
}

const key = (name: string) => name.trim().toLocaleLowerCase('en-IN');

/** Sensible names: the user's own credit card and Amazon Pay wallet when they have one. */
export function defaultAccountNames(current: Snapshot): AccountNames {
  const live = current.accounts.filter((a) => !a.archived);
  const card = live.find((a) => a.type === 'credit');
  const wallet =
    live.find((a) => a.type === 'wallet' && /amazon|apay/i.test(a.name)) ??
    live.find((a) => a.type === 'wallet');
  return {
    bank: live.find((a) => key(a.name) === 'bank')?.name ?? ROLE_ACCOUNTS.bank.name,
    card: card?.name ?? ROLE_ACCOUNTS.card.name,
    wallet: wallet?.name ?? ROLE_ACCOUNTS.wallet.name,
  };
}

export interface PlanRow {
  draft: Draft;
  target: DraftTarget;
  include: boolean;
}

export interface ImportPlan {
  /** New accounts, and existing ones that change (marked as savings). */
  accounts: Account[];
  newAccountNames: string[];
  tags: Tag[];
  entries: Entry[];
}

/** True when the user already has this entry: same day, kind, amount and title. */
export function isAlreadySaved(draft: Draft, target: DraftTarget, current: Snapshot): boolean {
  const title = key(draft.title);
  return current.entries.some(
    (e) =>
      e.deletedAt === null &&
      e.date === draft.date &&
      e.kind === target.kind &&
      e.amountPaise === draft.amountPaise &&
      key(e.title) === title,
  );
}

export function planImport(
  rows: readonly PlanRow[],
  current: Snapshot,
  names: AccountNames,
  now: Date = new Date(),
  newId: () => string = () => crypto.randomUUID(),
): ImportPlan {
  const accounts = new Map<string, Account>(); // by id: new or changed
  const newAccountNames: string[] = [];
  const known = [...current.accounts];
  const resolved = new Map<string, string>(); // role key -> account id

  function accountFor(role: AccountRole, savingsName?: string): string {
    const roleKey = role === 'savings' ? `savings:${key(savingsName ?? 'Savings')}` : role;
    const cached = resolved.get(roleKey);
    if (cached) return cached;
    const spec = ROLE_ACCOUNTS[role];
    const name =
      role === 'bank' || role === 'card' || role === 'wallet'
        ? names[role].trim() || spec.name
        : role === 'savings'
          ? (savingsName ?? spec.name)
          : spec.name;
    const wanted = [name, ...(spec.aliases ?? [])].map(key);
    let account = known.find((a) => wanted.includes(key(a.name)));
    if (account) {
      if (spec.isSavings && account.type === 'bank' && !account.isSavings) {
        account = { ...account, isSavings: true };
        accounts.set(account.id, account);
        known[known.findIndex((a) => a.id === account!.id)] = account;
      }
    } else {
      account = {
        id: newId(),
        name,
        type: spec.type,
        isSavings: spec.isSavings,
        color: nextColor(known.map((a) => a.color)),
        archived: false,
        sortOrder: known.reduce((max, a) => Math.max(max, a.sortOrder), -1) + 1,
      };
      known.push(account);
      accounts.set(account.id, account);
      newAccountNames.push(name);
    }
    resolved.set(roleKey, account.id);
    return account.id;
  }

  const tags: Tag[] = [];
  const knownTags = [...current.tags];
  function tagFor(name: string): string {
    if (key(name) === 'unknown') {
      const system = knownTags.find((t) => t.isSystem);
      if (system) return system.id;
    }
    const found =
      knownTags.find((t) => key(t.name) === key(name) && !t.archived) ??
      knownTags.find((t) => key(t.name) === key(name));
    if (found) return found.id;
    const tag: Tag = {
      id: newId(),
      name,
      color: nextColor(knownTags.map((t) => t.color)),
      isSystem: false,
      archived: false,
      sortOrder: knownTags.reduce((max, t) => Math.max(max, t.sortOrder), -1) + 1,
    };
    knownTags.push(tag);
    tags.push(tag);
    return tag.id;
  }

  const entries: Entry[] = [];
  rows.forEach((row, index) => {
    if (!row.include) return;
    const { draft, target } = row;
    // One millisecond apart keeps the notes' order within a day.
    const stamp = new Date(now.getTime() + index).toISOString();
    const base = {
      id: newId(),
      amountPaise: draft.amountPaise,
      title: draft.title,
      date: draft.date,
      repeatRuleId: null,
      periodKey: null,
      createdAt: stamp,
      updatedAt: stamp,
      deletedAt: null,
    };
    if (target.kind === 'spent') {
      entries.push({
        ...base,
        kind: 'spent',
        accountId: accountFor(target.account, draft.savingsName),
        via: null,
        tagIds: [tagFor(target.tag)],
      });
    } else if (target.kind === 'received') {
      entries.push({
        ...base,
        kind: 'received',
        receivedType: target.receivedType,
        accountId: accountFor(target.account, draft.savingsName),
        via: null,
      });
    } else {
      const from = accountFor(target.from, draft.savingsName);
      const to = accountFor(target.to, draft.savingsName);
      if (from !== to)
        entries.push({ ...base, kind: 'transfer', fromAccountId: from, toAccountId: to });
    }
  });

  return { accounts: [...accounts.values()], newAccountNames, tags, entries };
}
