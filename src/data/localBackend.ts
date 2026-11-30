import { createDb, type ExpenditureDb } from '../db/db';
import { DEFAULT_SETTINGS, SETTINGS_ID } from '../db/defaults';
import type { Backend, Snapshot } from './backend';

/**
 * Keeps data in this browser's IndexedDB (via Dexie). Used until Supabase is
 * connected; the data can then be moved over with Export and Import.
 */
export function createLocalBackend(db: ExpenditureDb = createDb()): Backend {
  return {
    label: 'This browser',
    kind: 'browser',

    async load(): Promise<Snapshot> {
      const [accounts, tags, entries, repeatRules, settings] = await Promise.all([
        db.accounts.orderBy('sortOrder').toArray(),
        db.tags.orderBy('sortOrder').toArray(),
        db.entries.toArray(),
        db.repeatRules.toArray(),
        db.settings.get(SETTINGS_ID),
      ]);
      // Settings saved by an older version may lack newer fields.
      return {
        accounts,
        tags,
        entries,
        repeatRules,
        settings: { ...DEFAULT_SETTINGS, ...settings },
      };
    },

    async putEntries(entries) {
      await db.entries.bulkPut([...entries]);
    },
    async putAccount(account) {
      await db.accounts.put(account);
    },
    async putTag(tag) {
      await db.tags.put(tag);
    },
    async putRepeatRule(rule) {
      await db.repeatRules.put(rule);
    },
    async putSettings(settings) {
      await db.settings.put(settings);
    },
    async deleteAccount(id) {
      await db.accounts.delete(id);
    },
    async deleteTag(id) {
      await db.tags.delete(id);
    },

    async replaceAll(snapshot) {
      await db.transaction(
        'rw',
        [db.entries, db.accounts, db.tags, db.repeatRules, db.settings],
        async () => {
          await Promise.all([
            db.entries.clear(),
            db.accounts.clear(),
            db.tags.clear(),
            db.repeatRules.clear(),
            db.settings.clear(),
          ]);
          await db.accounts.bulkAdd(snapshot.accounts);
          await db.tags.bulkAdd(snapshot.tags);
          await db.repeatRules.bulkAdd(snapshot.repeatRules);
          await db.entries.bulkAdd(snapshot.entries);
          await db.settings.add(snapshot.settings);
        },
      );
    },
  };
}
