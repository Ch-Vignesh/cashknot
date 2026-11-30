import { useMemo, useState } from 'react';
import { EditorLink } from './EditorLink';
import { useDescribe } from './useDescribe';
import { totals } from '../../domain/calc';
import type { Entry, LocalDate } from '../../domain/types';
import { Amount } from '../../ui/controls';
import { useSnapshot } from '../../data/dataContext';
import { dayLabel, newestFirst, shortDate, type EntryView } from './describe';
import styles from './EntryList.module.css';

const TONE_CLASS: Record<EntryView['tone'], string | undefined> = {
  spent: undefined,
  in: styles.amountIn,
  move: styles.amountMove,
};

export function EntryTile({ view, size = 42 }: { view: EntryView; size?: number }) {
  return (
    <span
      className={styles.tile}
      style={{ background: view.tileColor, width: size, height: size }}
      aria-hidden="true"
    >
      {view.letter}
    </span>
  );
}

/** One entry. The whole row opens it for editing ("Tap one to edit it"). */
export function EntryRow({
  entry,
  view,
  divider = 'bottom',
}: {
  entry: Entry;
  view: EntryView;
  divider?: 'top' | 'bottom';
}) {
  return (
    <li className={divider === 'top' ? styles.rowTop : styles.row}>
      <EditorLink target={{ entryId: entry.id }} className={styles.rowLink}>
        <EntryTile view={view} />
        <span className={styles.text}>
          <span className={styles.title}>{view.title}</span>
          <span className={styles.sub}>{view.sub}</span>
        </span>
        <span className={styles.end}>
          <Amount
            paise={entry.amountPaise}
            prefix={view.tone === 'in' ? '+' : ''}
            className={`${styles.amount} ${TONE_CLASS[view.tone] ?? ''}`}
          />
          {view.note ? <span className={styles.note}>{view.note}</span> : null}
          {view.unknown ? <span className={styles.details}>Add details</span> : null}
        </span>
      </EditorLink>
    </li>
  );
}

/** Recent entries grouped by day with each day's spent total (phone and tablet Home). */
export function DayGroups({ entries, today }: { entries: readonly Entry[]; today: LocalDate }) {
  const describe = useDescribe();
  const { accounts } = useSnapshot();
  const groups = useMemo(() => {
    const byDate = new Map<LocalDate, Entry[]>();
    for (const entry of [...entries].sort(newestFirst)) {
      const list = byDate.get(entry.date) ?? [];
      list.push(entry);
      byDate.set(entry.date, list);
    }
    return [...byDate.entries()].map(([date, list]) => ({
      date,
      list,
      spentPaise: totals(list, accounts).spentPaise,
    }));
  }, [entries, accounts]);

  return (
    <div className={styles.days}>
      {groups.map(({ date, list, spentPaise }) => (
        <section key={date} aria-label={dayLabel(date, today)}>
          <div className={styles.dayHeader}>
            <h3 className={styles.dayLabel}>{dayLabel(date, today)}</h3>
            <Amount paise={spentPaise} className={styles.dayTotal} />
          </div>
          <ul className={styles.list}>
            {list.map((entry) => (
              <EntryRow key={entry.id} entry={entry} view={describe(entry)} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

type SortKey = 'date' | 'amount';

/** Desktop Home: Date, What, Tag, Account and Amount, sortable by Date and Amount. */
export function EntryTable({ entries, caption }: { entries: readonly Entry[]; caption: string }) {
  const describe = useDescribe();
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({
    key: 'date',
    descending: true,
  });

  const rows = useMemo(() => {
    const sorted = [...entries].sort(
      sort.key === 'date'
        ? newestFirst
        : (a, b) => b.amountPaise - a.amountPaise || newestFirst(a, b),
    );
    if (!sort.descending) sorted.reverse();
    return sorted.map((entry) => ({ entry, view: describe(entry) }));
  }, [entries, sort, describe]);

  const toggle = (key: SortKey) =>
    setSort((current) =>
      current.key === key ? { key, descending: !current.descending } : { key, descending: true },
    );
  const ariaSort = (key: SortKey) =>
    sort.key === key ? (sort.descending ? 'descending' : 'ascending') : 'none';
  const arrow = (key: SortKey) => (sort.key === key ? (sort.descending ? ' ↓' : ' ↑') : '');

  return (
    <div className={styles.tableScroll}>
      <table className={styles.table}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" aria-sort={ariaSort('date')} className={styles.colDate}>
              <button type="button" className={styles.sortButton} onClick={() => toggle('date')}>
                Date{arrow('date')}
              </button>
            </th>
            <th scope="col">What</th>
            <th scope="col" className={styles.colTag}>
              Tag
            </th>
            <th scope="col">Account</th>
            <th scope="col" aria-sort={ariaSort('amount')} className={styles.colAmount}>
              <button type="button" className={styles.sortButton} onClick={() => toggle('amount')}>
                Amount{arrow('amount')}
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ entry, view }) => (
            <tr key={entry.id}>
              <td className={styles.cellDate}>{shortDate(entry.date)}</td>
              <td>
                <EditorLink target={{ entryId: entry.id }} className={styles.cellWhat}>
                  <span className={styles.cellTitle}>{view.title}</span>
                  {view.repeats ? (
                    <span className={styles.repeatBadge} title={`Repeats ${view.repeats}`}>
                      <span className="visually-hidden">, repeats {view.repeats}</span>
                      <span aria-hidden="true">↻</span>
                    </span>
                  ) : null}
                  {view.unknown ? <span className={styles.details}>Add details</span> : null}
                </EditorLink>
              </td>
              <td>
                <span
                  className={styles.tagPill}
                  style={{ background: view.tagColor, color: view.tagText }}
                >
                  {view.tagLabel}
                </span>
              </td>
              <td className={styles.cellAccount}>{view.accountText}</td>
              <td className={styles.cellAmount}>
                <Amount
                  paise={entry.amountPaise}
                  prefix={view.tone === 'in' ? '+' : ''}
                  className={`${styles.amount} ${TONE_CLASS[view.tone] ?? ''}`}
                />
                {view.note ? <span className={styles.note}>{view.note}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
