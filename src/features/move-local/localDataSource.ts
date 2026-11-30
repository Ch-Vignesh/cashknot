import type { Snapshot } from '../../data/backend';
import { createLocalBackend } from '../../data/localBackend';
import { DEFAULT_SETTINGS, DEFAULT_TAGS } from '../../db/defaults';

/** Reads and clears the data this browser kept before login (IndexedDB). */
export interface LocalDataSource {
  load(): Promise<Snapshot | null>;
  clear(): Promise<void>;
}

export const browserDataSource: LocalDataSource = {
  async load() {
    try {
      return await createLocalBackend().load();
    } catch {
      return null; // IndexedDB blocked or unavailable: nothing to move.
    }
  },
  async clear() {
    await createLocalBackend().replaceAll({
      accounts: [],
      tags: [...DEFAULT_TAGS],
      entries: [],
      repeatRules: [],
      settings: { ...DEFAULT_SETTINGS },
    });
  },
};
