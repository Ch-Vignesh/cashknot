import { createContext, useContext, useMemo } from 'react';
import type { MonthKey } from '../domain/calc';
import type { Account, LocalDate, Tag } from '../domain/types';
import type { Snapshot } from './backend';
import type { DataState, DataStore } from './store';

export interface DataContextValue {
  state: DataState;
  store: DataStore;
  /** Today's local date; changes at midnight. */
  today: LocalDate;
  /** The month Home, Calendar and Insights are showing. */
  month: MonthKey;
  setMonth: (month: MonthKey) => void;
}

export const DataContext = createContext<DataContextValue | null>(null);

export function useData(): DataContextValue {
  const value = useContext(DataContext);
  if (!value) throw new Error('useData must be used inside <DataProvider>');
  return value;
}

export function useSnapshot(): Snapshot {
  return useData().state.data;
}

export interface Lookups {
  accountsById: Map<string, Account>;
  tagsById: Map<string, Tag>;
  /** Accounts that can be picked: not archived, in order. */
  activeAccounts: Account[];
  /** Tags that can be picked: not archived, Unknown last. */
  activeTags: Tag[];
  /** The system tag used when none is picked. */
  unknownTag: Tag | undefined;
}

const byOrder = <T extends { sortOrder: number }>(a: T, b: T) => a.sortOrder - b.sortOrder;

/** Fast lookups by id, plus the lists pickers show. */
export function useLookups(): Lookups {
  const { accounts, tags } = useSnapshot();
  return useMemo(() => {
    const sortedTags = [...tags].sort(
      (a, b) => Number(a.isSystem) - Number(b.isSystem) || byOrder(a, b),
    );
    return {
      accountsById: new Map(accounts.map((a) => [a.id, a])),
      tagsById: new Map(tags.map((t) => [t.id, t])),
      activeAccounts: accounts.filter((a) => !a.archived).sort(byOrder),
      activeTags: sortedTags.filter((t) => !t.archived),
      unknownTag: tags.find((t) => t.isSystem),
    };
  }, [accounts, tags]);
}
