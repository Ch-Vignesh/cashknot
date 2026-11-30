import { useMemo } from 'react';
import { useLookups, useSnapshot } from '../../data/dataContext';
import type { Entry } from '../../domain/types';
import { describeEntry } from './describe';

/** Lookups describeEntry needs, including repeat rules. */
export function useDescribe() {
  const { accountsById, tagsById } = useLookups();
  const { repeatRules } = useSnapshot();
  return useMemo(() => {
    const rulesById = new Map(repeatRules.map((r) => [r.id, r]));
    return (entry: Entry) => describeEntry(entry, { accountsById, tagsById, rulesById });
  }, [accountsById, tagsById, repeatRules]);
}
