import { Dexie, type EntityTable } from 'dexie';
import type { Account, Entry, RepeatRule, Settings, Tag } from '../domain/types';
import { DEFAULT_SETTINGS, DEFAULT_TAGS } from './defaults';

export const DB_NAME = 'expenditure-app';

export type ExpenditureDb = Dexie & {
  entries: EntityTable<Entry, 'id'>;
  accounts: EntityTable<Account, 'id'>;
  tags: EntityTable<Tag, 'id'>;
  repeatRules: EntityTable<RepeatRule, 'id'>;
  settings: EntityTable<Settings, 'id'>;
};

/**
 * Schema versions. Never change a version that has shipped: add a new
 * `db.version(n + 1)` with an `.upgrade()` instead, so later changes are
 * migrations and never data loss. Each migration gets a test that loads a
 * backup from the previous version.
 */
function declareSchema(db: Dexie): void {
  db.version(1).stores({
    // Only indexed fields are listed; Dexie stores every field.
    entries: 'id, date, [date+kind], accountId, [repeatRuleId+periodKey]',
    accounts: 'id, sortOrder',
    tags: 'id, sortOrder',
    repeatRules: 'id',
    settings: 'id',
  });
}

export function createDb(name: string = DB_NAME): ExpenditureDb {
  const db = new Dexie(name) as ExpenditureDb;
  declareSchema(db);

  // Runs once, when the database is first created on this device.
  db.on('populate', async (tx) => {
    await tx.table<Tag, string>('tags').bulkAdd([...DEFAULT_TAGS]);
    await tx.table<Settings, string>('settings').add(DEFAULT_SETTINGS);
  });

  return db;
}
