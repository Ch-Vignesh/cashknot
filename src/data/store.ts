import { DEFAULT_SETTINGS, DEFAULT_TAGS, EXTRA_COLORS, PICKABLE_COLORS } from '../db/defaults';
import { dueEntries, ruleFromEntry, updateRule } from '../domain/repeat';
import type {
  Account,
  AccountType,
  Entry,
  RepeatFrequency,
  RepeatRule,
  Settings,
  Tag,
} from '../domain/types';
import type { Backend, BackendKind, Snapshot } from './backend';
import { isSyncingBackend, type SyncingBackend } from './offlineBackend';

export type DataStatus = 'loading' | 'ready' | 'error';

export interface DataState {
  status: DataStatus;
  error: string | null;
  data: Snapshot;
  /** Result of navigator.storage.persist(); null when unknown or unsupported. */
  persisted: boolean | null;
}

export const EMPTY_SNAPSHOT: Snapshot = {
  accounts: [],
  tags: [],
  entries: [],
  repeatRules: [],
  settings: DEFAULT_SETTINGS,
};

const newId = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

function upsert<T extends { id: string }>(list: readonly T[], item: T): T[] {
  const index = list.findIndex((existing) => existing.id === item.id);
  if (index === -1) return [...list, item];
  const next = [...list];
  next[index] = item;
  return next;
}

/** Adds or replaces by id, keeping existing items in place. Linear, for big imports. */
function upsertMany<T extends { id: string }>(list: readonly T[], items: readonly T[]): T[] {
  const byId = new Map(list.map((item) => [item.id, item]));
  for (const item of items) byId.set(item.id, item);
  return [...byId.values()];
}

/** The first palette color nobody uses yet, else the extras in turn. */
export function nextColor(used: readonly string[]): string {
  const taken = new Set(used.map((c) => c.toUpperCase()));
  const free = [...EXTRA_COLORS, ...PICKABLE_COLORS].find((c) => !taken.has(c.toUpperCase()));
  return free ?? EXTRA_COLORS[used.length % EXTRA_COLORS.length] ?? '#5EE0D0';
}

export interface SaveEntryOptions {
  /** For a new entry: also create a monthly or yearly repeat rule from it. */
  repeat?: RepeatFrequency | null;
  /** For an edited generated entry: "This and future ones" also updates its rule. */
  applyToRule?: boolean;
}

/**
 * Holds one user's data in memory and writes changes through to a Backend.
 * Updates are applied at once (so every figure on screen changes instantly)
 * and rolled back if the backend refuses them.
 */
export class DataStore {
  private state: DataState = {
    status: 'loading',
    error: null,
    data: EMPTY_SNAPSHOT,
    persisted: null,
  };
  private listeners = new Set<() => void>();
  /** Saves still on their way; a background refresh waits for none. */
  private inFlight = 0;
  private errorListeners = new Set<(error: Error) => void>();

  private readonly backend: Backend;

  constructor(backend: Backend) {
    this.backend = backend;
  }

  get backendLabel(): string {
    return this.backend.label;
  }

  get backendKind(): BackendKind {
    return this.backend.kind;
  }

  /** Offline queue and sync, when the backend has them (the Supabase one does). */
  get syncing(): SyncingBackend | null {
    return isSyncingBackend(this.backend) ? this.backend : null;
  }

  /** Called when a save fails (after the change on screen is undone). */
  onWriteError = (listener: (error: Error) => void) => {
    this.errorListeners.add(listener);
    return () => {
      this.errorListeners.delete(listener);
    };
  };

  /** Data from elsewhere, fitted to this backend (new ids, matched tags) first. */
  private prepare(incoming: Snapshot): Snapshot {
    return this.backend.prepareImport?.(incoming, this.data) ?? incoming;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): DataState => this.state;

  private setState(patch: Partial<DataState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  private get data(): Snapshot {
    return this.state.data;
  }

  /** Applies a change in memory, persists it, and undoes it if persisting fails. */
  private async commit(next: Snapshot, persist: () => Promise<void>): Promise<void> {
    const previous = this.data;
    this.setState({ data: next });
    this.inFlight += 1;
    try {
      await persist();
      this.backend.remember?.(this.data);
    } catch (error) {
      this.setState({ data: previous });
      const failure = error instanceof Error ? error : new Error(String(error));
      this.errorListeners.forEach((listener) => listener(failure));
      throw failure;
    } finally {
      this.inFlight -= 1;
    }
  }

  async load(): Promise<void> {
    this.setState({ status: 'loading', error: null });
    try {
      const data = await this.backend.load();
      this.setState({ status: 'ready', data });
      this.backend.remember?.(data);
      void this.checkPersisted();
    } catch (error) {
      this.setState({
        status: 'error',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Reloads quietly (no loading screen), e.g. when the tab comes back into
   * view, so changes from the widget or another device show up. Skipped
   * while a save is on its way, so nothing on screen is lost.
   */
  async refresh(): Promise<void> {
    if (this.state.status !== 'ready' || this.inFlight > 0) return;
    try {
      const data = await this.backend.load();
      if (this.inFlight > 0) return;
      this.setState({ data });
      this.backend.remember?.(data);
    } catch {
      // Offline or the server is unreachable: keep what's on screen.
    }
  }

  /** Creates every repeat entry that has come due. Returns how many were added. */
  async runRepeats(today: string): Promise<number> {
    if (this.state.status !== 'ready') return 0;
    const due = dueEntries(this.data.repeatRules, this.data.entries, today, {
      newId,
      now: nowIso(),
    });
    if (due.length === 0) return 0;
    await this.commit({ ...this.data, entries: upsertMany(this.data.entries, due) }, () =>
      this.backend.putEntries(due),
    );
    return due.length;
  }

  async saveEntry(entry: Entry, options: SaveEntryOptions = {}): Promise<Entry> {
    const isNew = !this.data.entries.some((e) => e.id === entry.id);
    let saved: Entry = { ...entry, updatedAt: nowIso() };
    let rules = this.data.repeatRules;
    const ruleWrites: RepeatRule[] = [];

    if (isNew && options.repeat) {
      const made = ruleFromEntry(saved, options.repeat, newId());
      saved = made.entry;
      ruleWrites.push(made.rule);
    } else if (!isNew && options.applyToRule && saved.repeatRuleId) {
      const rule = rules.find((r) => r.id === saved.repeatRuleId);
      if (rule) {
        const template = ruleFromEntry(saved, rule.frequency, rule.id).rule.template;
        ruleWrites.push(updateRule(rule, { template }));
      }
    }
    rules = upsertMany(rules, ruleWrites);

    const accountId = saved.kind === 'transfer' ? null : saved.accountId;
    const settingsChanged = Boolean(
      accountId && accountId !== this.data.settings.lastUsedAccountId,
    );
    const settings: Settings = settingsChanged
      ? { ...this.data.settings, lastUsedAccountId: accountId }
      : this.data.settings;

    const firstEntry = this.data.entries.length === 0;
    await this.commit(
      {
        ...this.data,
        entries: upsert(this.data.entries, saved),
        repeatRules: rules,
        settings,
      },
      async () => {
        for (const rule of ruleWrites) await this.backend.putRepeatRule(rule);
        await this.backend.putEntries([saved]);
        if (settingsChanged) await this.backend.putSettings(settings);
      },
    );
    if (firstEntry) void this.requestPersistence();
    return saved;
  }

  /** Soft delete, so Undo can bring it back and deleted repeats aren't recreated. */
  async deleteEntry(id: string): Promise<void> {
    const entry = this.data.entries.find((e) => e.id === id);
    if (!entry) return;
    const deleted = { ...entry, deletedAt: nowIso(), updatedAt: nowIso() };
    await this.commit({ ...this.data, entries: upsert(this.data.entries, deleted) }, () =>
      this.backend.putEntries([deleted]),
    );
  }

  async restoreEntry(id: string): Promise<void> {
    const entry = this.data.entries.find((e) => e.id === id);
    if (!entry) return;
    const restored = { ...entry, deletedAt: null, updatedAt: nowIso() };
    await this.commit({ ...this.data, entries: upsert(this.data.entries, restored) }, () =>
      this.backend.putEntries([restored]),
    );
  }

  async addAccount(input: {
    name: string;
    type: AccountType;
    isSavings?: boolean;
  }): Promise<Account> {
    const accounts = this.data.accounts;
    const account: Account = {
      id: newId(),
      name: input.name.trim(),
      type: input.type,
      isSavings: input.type === 'bank' && Boolean(input.isSavings),
      color: nextColor(accounts.map((a) => a.color)),
      archived: false,
      sortOrder: accounts.reduce((max, a) => Math.max(max, a.sortOrder), -1) + 1,
    };
    await this.saveAccount(account);
    return account;
  }

  async saveAccount(account: Account): Promise<void> {
    const clean = { ...account, isSavings: account.type === 'bank' && account.isSavings };
    await this.commit({ ...this.data, accounts: upsert(this.data.accounts, clean) }, () =>
      this.backend.putAccount(clean),
    );
  }

  /** True when any entry (deleted ones too) or repeat rule refers to the account. */
  isAccountUsed(id: string): boolean {
    const uses = (e: Entry | RepeatRule['template']) =>
      e.kind === 'transfer' ? e.fromAccountId === id || e.toAccountId === id : e.accountId === id;
    return this.data.entries.some(uses) || this.data.repeatRules.some((r) => uses(r.template));
  }

  /** Spec: an account used by any entry can't be deleted, only archived. */
  async deleteAccount(id: string): Promise<void> {
    if (this.isAccountUsed(id))
      throw new Error('This account is used by entries; archive it instead.');
    await this.commit(
      { ...this.data, accounts: this.data.accounts.filter((a) => a.id !== id) },
      () => this.backend.deleteAccount(id),
    );
  }

  isTagUsed(id: string): boolean {
    const uses = (e: Entry | RepeatRule['template']) => e.kind === 'spent' && e.tagIds.includes(id);
    return this.data.entries.some(uses) || this.data.repeatRules.some((r) => uses(r.template));
  }

  async deleteTag(id: string): Promise<void> {
    const tag = this.data.tags.find((t) => t.id === id);
    if (!tag || tag.isSystem) throw new Error('Unknown can’t be removed.');
    if (this.isTagUsed(id)) throw new Error('This tag is used by entries; archive it instead.');
    await this.commit({ ...this.data, tags: this.data.tags.filter((t) => t.id !== id) }, () =>
      this.backend.deleteTag(id),
    );
  }

  async addTag(name: string): Promise<Tag> {
    const tags = this.data.tags;
    const tag: Tag = {
      id: newId(),
      name: name.trim(),
      color: nextColor(tags.map((t) => t.color)),
      isSystem: false,
      archived: false,
      sortOrder: tags.reduce((max, t) => Math.max(max, t.sortOrder), -1) + 1,
    };
    await this.saveTag(tag);
    return tag;
  }

  async saveTag(tag: Tag): Promise<void> {
    // Unknown can't be archived.
    const clean = tag.isSystem ? { ...tag, archived: false } : tag;
    await this.commit({ ...this.data, tags: upsert(this.data.tags, clean) }, () =>
      this.backend.putTag(clean),
    );
  }

  async updateSettings(patch: Partial<Omit<Settings, 'id'>>): Promise<void> {
    const settings = { ...this.data.settings, ...patch };
    await this.commit({ ...this.data, settings }, () => this.backend.putSettings(settings));
  }

  async saveRepeatRule(rule: RepeatRule): Promise<void> {
    await this.commit({ ...this.data, repeatRules: upsert(this.data.repeatRules, rule) }, () =>
      this.backend.putRepeatRule(rule),
    );
  }

  /** Import: "replace" swaps everything; "merge" adds or updates by id. */
  async importSnapshot(raw: Snapshot, mode: 'replace' | 'merge'): Promise<void> {
    const incoming = this.prepare(raw);
    if (mode === 'replace') {
      await this.commit(incoming, () => this.backend.replaceAll(incoming));
      return;
    }
    const merged: Snapshot = {
      accounts: upsertMany(this.data.accounts, incoming.accounts),
      tags: upsertMany(this.data.tags, incoming.tags),
      entries: upsertMany(this.data.entries, incoming.entries),
      repeatRules: upsertMany(this.data.repeatRules, incoming.repeatRules),
      settings: this.data.settings,
    };
    await this.commit(merged, () => this.backend.replaceAll(merged));
  }

  /**
   * Adds imported entries with any new accounts and tags they need, in one
   * change. Accounts and tags may also be updated (for example marked as
   * savings).
   */
  async addImported(input: {
    accounts: readonly Account[];
    tags: readonly Tag[];
    entries: readonly Entry[];
  }): Promise<void> {
    const next: Snapshot = {
      ...this.data,
      accounts: upsertMany(this.data.accounts, input.accounts),
      tags: upsertMany(this.data.tags, input.tags),
      entries: upsertMany(this.data.entries, input.entries),
    };
    await this.commit(next, async () => {
      for (const account of input.accounts) await this.backend.putAccount(account);
      for (const tag of input.tags) await this.backend.putTag(tag);
      if (input.entries.length > 0) await this.backend.putEntries(input.entries);
    });
  }

  /** Back to a fresh start: default tags and settings, nothing else. */
  async deleteAll(): Promise<void> {
    const fresh = this.prepare({
      ...EMPTY_SNAPSHOT,
      tags: [...DEFAULT_TAGS],
      settings: { ...DEFAULT_SETTINGS, onboarded: true },
    });
    await this.commit(fresh, () => this.backend.replaceAll(fresh));
  }

  /**
   * Moves data kept in this browser (from before login) into the account:
   * merged in, with the browser's default tags and same-named accounts
   * matched to the account's own. An account that hasn't been set up yet
   * also takes the browser's settings (budget, payment apps…).
   */
  async moveIn(local: Snapshot): Promise<void> {
    const incoming = this.prepare(local);
    const current = this.data;
    const settings: Settings = current.settings.onboarded
      ? current.settings
      : { ...incoming.settings, id: current.settings.id, onboarded: true };
    const merged: Snapshot = {
      accounts: upsertMany(current.accounts, incoming.accounts),
      tags: upsertMany(current.tags, incoming.tags),
      entries: upsertMany(current.entries, incoming.entries),
      repeatRules: upsertMany(current.repeatRules, incoming.repeatRules),
      settings,
    };
    await this.commit(merged, () => this.backend.replaceAll(merged));
  }

  private async checkPersisted() {
    try {
      const persisted = (await navigator.storage?.persisted?.()) ?? null;
      this.setState({ persisted });
    } catch {
      // Not supported; leave as unknown.
    }
  }

  /** Spec: ask the browser to keep the data after the first entry. */
  async requestPersistence(): Promise<boolean | null> {
    try {
      const persisted = (await navigator.storage?.persist?.()) ?? null;
      this.setState({ persisted });
      return persisted;
    } catch {
      return null;
    }
  }
}
