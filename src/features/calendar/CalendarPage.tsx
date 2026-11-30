import { addDays, format, getDay } from 'date-fns';
import { useMemo, useState } from 'react';
import { useData, useLookups } from '../../data/dataContext';
import {
  dailyReferencePaise,
  dayTotals,
  daysInMonthKey,
  entriesInMonth,
  heatLevel,
  missedDays,
  monthOf,
  shiftMonth,
  totals,
  type HeatLevel,
} from '../../domain/calc';
import { parseLocalDate, toLocalDate } from '../../domain/dates';
import { projectedOccurrences, type Projection } from '../../domain/repeat';
import type { Entry, LocalDate } from '../../domain/types';
import { MonthSwitcher } from '../../ui/controls';
import { PlusIcon } from '../../ui/icons';
import { PrivacyToggle } from '../../ui/PrivacyToggle';
import { DESKTOP, useMediaQuery } from '../../ui/useMediaQuery';
import { describeEntry, longDayLabel, monthTitleWithYear, newestFirst } from '../entries/describe';
import { EditorLink } from '../entries/EditorLink';
import { EntryRow } from '../entries/EntryList';
import { useDescribe } from '../entries/useDescribe';
import { templateTitle } from '../home/homeData';
import styles from './CalendarPage.module.css';
import { useMoney } from '../../ui/money';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HEAT_CLASS: Record<HeatLevel, string | undefined> = {
  0: styles.heat0,
  1: styles.heat1,
  2: styles.heat2,
  3: styles.heat3,
  4: styles.heat4,
};

export function CalendarPage() {
  const money = useMoney();
  const { state, today, month, setMonth } = useData();
  const { entries, accounts, repeatRules, settings } = state.data;
  const { accountsById, tagsById } = useLookups();
  const describe = useDescribe();
  const desktop = useMediaQuery(DESKTOP);
  const [picked, setPicked] = useState<{ month: string; date: LocalDate } | null>(null);

  const defaultDay = month === monthOf(today) ? today : `${month}-01`;
  const selected = picked?.month === month ? picked.date : defaultDay;

  const view = useMemo(() => {
    const inMonth = entriesInMonth(entries, month);
    const days = daysInMonthKey(month);
    const monthEnd = `${month}-${String(days).padStart(2, '0')}`;
    const tomorrow = toLocalDate(addDays(parseLocalDate(today), 1));
    const from = tomorrow > `${month}-01` ? tomorrow : `${month}-01`;
    const projections =
      from <= monthEnd ? projectedOccurrences(repeatRules, entries, from, monthEnd) : [];
    const projectionsByDay = new Map<LocalDate, Projection[]>();
    for (const p of projections)
      projectionsByDay.set(p.date, [...(projectionsByDay.get(p.date) ?? []), p]);
    const entriesByDay = new Map<LocalDate, Entry[]>();
    for (const e of [...inMonth].sort(newestFirst))
      entriesByDay.set(e.date, [...(entriesByDay.get(e.date) ?? []), e]);
    return {
      inMonth,
      days,
      totals: dayTotals(entries, month),
      missed: new Set(missedDays(entries, month, today)),
      reference: dailyReferencePaise(entries, month, settings.monthlyBudgetPaise),
      projectionsByDay,
      entriesByDay,
      sums: totals(inMonth, accounts),
    };
  }, [entries, accounts, repeatRules, settings.monthlyBudgetPaise, month, today]);

  const weekStart = settings.weekStartsOn;
  const weekdays = [...WEEKDAYS.slice(weekStart), ...WEEKDAYS.slice(0, weekStart)];
  const leading = (getDay(parseLocalDate(`${month}-01`)) - weekStart + 7) % 7;
  const isCurrent = month === monthOf(today);
  const missedCount = view.missed.size;
  const summary =
    `${money(view.sums.actuallySpentPaise)} actually spent${isCurrent ? ' so far' : ''}` +
    (isCurrent
      ? missedCount === 0
        ? ', every day logged'
        : `, ${missedCount} ${missedCount === 1 ? 'day' : 'days'} with nothing logged`
      : '');

  const cells = Array.from({ length: view.days }, (_, i) => {
    const day = i + 1;
    const date = `${month}-${String(day).padStart(2, '0')}`;
    const total = view.totals.get(date);
    const dayEntries = view.entriesByDay.get(date) ?? [];
    const coming = view.projectionsByDay.get(date) ?? [];
    const missed = view.missed.has(date);
    const past = date <= today;
    let label = '';
    let longLabel = '';
    let heat: HeatLevel | null = null;
    // Extra words for screen readers; the visible text stays part of the button's name.
    let spoken = '';
    if (missed) {
      label = '–';
      longLabel = 'Nothing logged';
      spoken = desktop ? '' : ', nothing logged';
    } else if (total) {
      heat = heatLevel(total.spentPaise, view.reference);
      label = money.compact(total.spentPaise);
      longLabel = money(total.spentPaise);
      spoken = `, ${money.spoken(total.spentPaise)} spent`;
    } else if (coming.length > 0 && !past) {
      const first = coming[0] as Projection;
      const amount = coming.reduce((sum, p) => sum + p.rule.template.amountPaise, 0);
      label = money.compact(amount);
      longLabel = `${templateTitle(first.rule.template, (id) => (id && tagsById.get(id)?.name) || 'Unknown')} ${money(first.rule.template.amountPaise)}`;
      spoken = `, ${money.spoken(amount)} coming up`;
    }
    if (date === today) spoken += ', today';
    return {
      day,
      date,
      label,
      longLabel,
      heat,
      spoken,
      missed,
      coming: coming.length > 0,
      dayEntries,
    };
  });

  const selectedEntries = view.entriesByDay.get(selected) ?? [];
  const selectedComing = view.projectionsByDay.get(selected) ?? [];
  const selectedTotals = totals(selectedEntries, accounts);
  const future = selected > today;
  const panelSummary = future
    ? selectedComing.length > 0
      ? 'Adds itself on this day'
      : 'Nothing planned'
    : selectedEntries.length === 0
      ? 'Nothing logged'
      : `${money(selectedTotals.spentPaise)} spent${
          selectedTotals.gotBackPaise > 0 ? `, ${money(selectedTotals.gotBackPaise)} back` : ''
        }`;
  const emptyPast = !future && selectedEntries.length === 0;
  const emptyMessage = emptyPast
    ? 'Missed something? Add it to this day and every total updates.'
    : future && selectedEntries.length === 0 && selectedComing.length === 0
      ? 'Plan a payment for this day, or leave it empty.'
      : null;
  const selectedShort = format(parseLocalDate(selected), 'd MMM');
  const monthName = format(parseLocalDate(`${month}-01`), 'MMMM');

  return (
    <div className={styles.page}>
      <title>{`Calendar, ${monthTitleWithYear(month)} · CashKnot`}</title>
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <MonthSwitcher
            title={monthTitleWithYear(month)}
            size={desktop ? 'lg' : 'md'}
            onPrevious={() => setMonth(shiftMonth(month, -1))}
            onNext={() => setMonth(shiftMonth(month, 1))}
          />
          <span className={styles.phoneOnly}>
            <PrivacyToggle />
          </span>
        </div>
        <p className={styles.summary}>{summary}</p>
      </header>

      <div className={styles.layout}>
        <section className={styles.gridCard} aria-label="Month grid">
          <div className={styles.weekdays} aria-hidden="true">
            {weekdays.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className={styles.grid}>
            {Array.from({ length: leading }, (_, i) => (
              <span key={`blank-${i}`} aria-hidden="true" />
            ))}
            {cells.map((cell) => (
              <button
                key={cell.date}
                type="button"
                aria-pressed={cell.date === selected}
                onClick={() => setPicked({ month, date: cell.date })}
                className={[
                  styles.cell,
                  cell.heat !== null ? HEAT_CLASS[cell.heat] : '',
                  cell.missed ? styles.missed : '',
                  cell.date === today ? styles.today : '',
                  cell.date === selected ? styles.selected : '',
                ].join(' ')}
              >
                {/* Real spaces between the parts, so it reads "8 November 1.5k, …". */}
                <span className={styles.dayNumber}>
                  {cell.day} <span className="visually-hidden">{monthName}</span>
                </span>{' '}
                <span
                  className={`${styles.cellLabel} ${cell.coming && !cell.heat && !cell.missed ? styles.comingLabel : ''}`}
                >
                  {cell.coming && !desktop ? (
                    <span className={styles.repeatDot} aria-hidden="true" />
                  ) : null}
                  <span aria-hidden={!desktop && cell.missed ? true : undefined}>
                    {desktop ? cell.longLabel : cell.label}
                  </span>
                </span>
                {desktop ? (
                  <span className={styles.stripes} aria-hidden="true">
                    {cell.dayEntries.slice(0, 8).map((entry) => (
                      <span
                        key={entry.id}
                        style={{
                          background: describeEntry(entry, { accountsById, tagsById }).tileColor,
                        }}
                      />
                    ))}
                    {cell.coming ? <span className={styles.stripeRepeat} /> : null}
                  </span>
                ) : null}
                <span className="visually-hidden">{cell.spoken}</span>
              </button>
            ))}
          </div>
          <div className={styles.legend}>
            <span className={styles.legendItem}>
              Less
              <span className={`${styles.swatch} ${styles.heat1}`} aria-hidden="true" />
              <span className={`${styles.swatch} ${styles.heat2}`} aria-hidden="true" />
              <span className={`${styles.swatch} ${styles.heat3}`} aria-hidden="true" />
              <span className={`${styles.swatch} ${styles.heat4}`} aria-hidden="true" />
              More
            </span>
            <span className={styles.legendItem}>
              <span className={`${styles.swatch} ${styles.swatchMissed}`} aria-hidden="true" />
              Nothing logged
            </span>
            <span className={styles.legendItem}>
              {desktop ? (
                <>
                  <span className={styles.stripeSample} aria-hidden="true" />
                  One stripe per entry, in its tag color
                </>
              ) : (
                <>
                  <span className={styles.repeatDot} aria-hidden="true" />
                  Repeats
                </>
              )}
            </span>
          </div>
        </section>

        <section className={styles.panel} aria-live="polite" aria-labelledby="day-panel-title">
          <div className={styles.panelHeader}>
            <h2 id="day-panel-title" className={styles.panelTitle}>
              {longDayLabel(selected)}
            </h2>
            <p className={styles.panelSummary}>{panelSummary}</p>
          </div>
          {emptyMessage ? <p className={styles.empty}>{emptyMessage}</p> : null}
          <ul className={styles.entries}>
            {selectedEntries.map((entry) => (
              <EntryRow key={entry.id} entry={entry} view={describe(entry)} divider="top" />
            ))}
            {selectedComing.map((p) => (
              <li key={`${p.rule.id}-${p.periodKey}`} className={styles.projection}>
                <span className={styles.projectionTile} aria-hidden="true">
                  ↻
                </span>
                <span className={styles.projectionText}>
                  <span className={styles.projectionTitle}>
                    {templateTitle(
                      p.rule.template,
                      (id) => (id && tagsById.get(id)?.name) || 'Unknown',
                    )}
                  </span>
                  <span className={styles.projectionSub}>Repeats {p.rule.frequency}</span>
                </span>
                <span className={styles.projectionEnd}>
                  <span className="amount">{money(p.rule.template.amountPaise)}</span>
                  <span className={styles.projectionNote}>Automatic</span>
                </span>
              </li>
            ))}
          </ul>
          <EditorLink
            target={{ date: selected }}
            className={emptyPast ? styles.addFilled : styles.addOutline}
          >
            <PlusIcon size={20} />
            Add to {selectedShort}
          </EditorLink>
        </section>
      </div>
    </div>
  );
}
