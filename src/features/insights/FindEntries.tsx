import { useId, useMemo, useState } from 'react';
import { useData, useLookups } from '../../data/dataContext';
import { GOT_BACK_TYPES, RECEIVED_TYPES, totals } from '../../domain/calc';
import type { Entry, LocalDate } from '../../domain/types';
import { useMoney } from '../../ui/money';
import { RECEIVED_LABELS } from '../entries/describe';
import { DayGroups } from '../entries/EntryList';
import { matchFilter, type EntryFilter } from './entryFilter';
import styles from './InsightsPage.module.css';

/**
 * "Find entries": one dropdown to see the month's entries for a tag, a kind
 * of money in (salary, refunds…) or an account, with their total. The
 * details stay out of the way until someone asks for them.
 */
export function FindEntries({
  entries,
  today,
  wide,
}: {
  entries: readonly Entry[];
  today: LocalDate;
  wide: boolean;
}) {
  const money = useMoney();
  const { activeTags, activeAccounts } = useLookups();
  const { state } = useData();
  const [filter, setFilter] = useState<EntryFilter>('');
  const id = useId();
  const matches = useMemo(() => matchFilter(entries, filter), [entries, filter]);

  const sums = totals(matches, state.data.accounts);
  const moved = matches
    .filter((e) => e.kind === 'transfer')
    .reduce((sum, e) => sum + e.amountPaise, 0);
  const moneyIn = sums.gotBackPaise + sums.incomePaise;
  const parts = [
    sums.spentPaise ? `${money(sums.spentPaise)} spent` : null,
    moneyIn ? `${money(moneyIn)} in` : null,
    moved ? `${money(moved)} moved` : null,
  ].filter(Boolean);

  return (
    <section
      className={`${styles.card} ${wide ? styles.wide : ''}`}
      aria-labelledby={`${id}-title`}
    >
      <div className={styles.cardHeader}>
        <h2 id={`${id}-title`} className={styles.cardTitle}>
          Find entries
        </h2>
      </div>
      <label className={styles.findLabel} htmlFor={id}>
        Show this month’s
      </label>
      <select
        id={id}
        className={styles.findSelect}
        value={filter}
        onChange={(e) => setFilter(e.target.value as EntryFilter)}
      >
        <option value="">Choose a tag, kind of money in or account</option>
        <optgroup label="Spending by tag">
          {activeTags.map((tag) => (
            <option key={tag.id} value={`tag:${tag.id}`}>
              {tag.name}
            </option>
          ))}
        </optgroup>
        <optgroup label="Money in">
          {RECEIVED_TYPES.map((type) => (
            <option key={type} value={`in:${type}`}>
              {RECEIVED_LABELS[type]}
              {GOT_BACK_TYPES.has(type) ? ' (lowers spending)' : ''}
            </option>
          ))}
        </optgroup>
        <optgroup label="Account">
          {activeAccounts.map((account) => (
            <option key={account.id} value={`acct:${account.id}`}>
              {account.name}
            </option>
          ))}
          <option value="moves">Transfers between accounts</option>
        </optgroup>
      </select>
      {filter === '' ? null : matches.length === 0 ? (
        <p className={styles.muted} aria-live="polite">
          Nothing this month.
        </p>
      ) : (
        <>
          <p className={styles.findTotal} aria-live="polite">
            {matches.length} {matches.length === 1 ? 'entry' : 'entries'}
            {parts.length ? `: ${parts.join(', ')}` : ''}
          </p>
          <DayGroups entries={matches} today={today} />
        </>
      )}
    </section>
  );
}
