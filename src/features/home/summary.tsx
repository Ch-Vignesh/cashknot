import { Link } from 'react-router';
import { useLookups, useSnapshot } from '../../data/dataContext';
import type { BudgetStatus, Share } from '../../domain/calc';
import type { Projection } from '../../domain/repeat';
import type { Paise } from '../../domain/types';
import { Amount, SectionHeader } from '../../ui/controls';
import { shortDate } from '../entries/describe';
import { templateTitle, useTagShares } from './homeData';
import styles from './HomePage.module.css';
import { useMoney } from '../../ui/money';

/* ---------- Main card pieces ---------- */

export function BudgetBar({
  budget,
  tone = 'card',
}: {
  budget: BudgetStatus;
  tone?: 'card' | 'page';
}) {
  const marker = budget.dayOfMonth === null ? null : (budget.dayOfMonth / budget.daysInMonth) * 100;
  const label =
    `${budget.usedPercent}% of budget used` +
    (budget.monthGonePercent === null ? '' : `, ${budget.monthGonePercent}% of the month gone`);
  return (
    <div
      role="img"
      aria-label={label}
      className={tone === 'card' ? styles.budgetTrack : styles.budgetTrackPage}
    >
      <div
        className={tone === 'card' ? styles.budgetFill : styles.budgetFillPage}
        style={{ width: `${Math.min(100, budget.usedPercent)}%` }}
      />
      {marker === null ? null : (
        <div
          className={tone === 'card' ? styles.budgetMarker : styles.budgetMarkerPage}
          style={{ left: `${Math.min(99.5, marker)}%` }}
        />
      )}
    </div>
  );
}

/* ---------- Where it went ---------- */

export function WhereItWent({
  shares,
  className,
}: {
  shares: readonly Share[];
  className?: string;
}) {
  const money = useMoney();
  const items = useTagShares(shares);
  const label = `Spending by tag: ${items.map((i) => `${i.name} ${money(i.amountPaise)}`).join(', ')}`;
  return (
    <section className={`${styles.section} ${className ?? ''}`} aria-labelledby="where-it-went">
      <SectionHeader
        id="where-it-went"
        title="Where it went"
        action={<Link to="/insights">All insights</Link>}
      />
      {items.length === 0 ? (
        <p className={styles.muted}>Nothing spent this month yet.</p>
      ) : (
        <>
          <div className={styles.ribbon} role="img" aria-label={label}>
            {items.map((item) => (
              <span
                key={item.id}
                style={{ flex: `${item.amountPaise} 1 0px`, background: item.color }}
              />
            ))}
          </div>
          <ul className={styles.legend}>
            {items.map((item) => (
              <li key={item.id}>
                <span
                  className={styles.legendDot}
                  style={{ background: item.color }}
                  aria-hidden="true"
                />
                <span className={styles.legendName}>{item.name}</span>
                <Amount paise={item.amountPaise} className={styles.legendAmount} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/* ---------- Coming up ---------- */

export function ComingUp({
  items,
  className,
}: {
  items: readonly Projection[];
  className?: string;
}) {
  const { tagsById } = useLookups();
  const tagName = (id: string | undefined) => (id && tagsById.get(id)?.name) || 'Unknown';
  return (
    <section className={`${styles.section} ${className ?? ''}`} aria-labelledby="coming-up">
      <h2 id="coming-up" className={styles.sectionTitle}>
        Coming up
      </h2>
      <ul className={styles.upcoming}>
        {items.map((item) => (
          <li key={`${item.rule.id}-${item.periodKey}`}>
            <span className={styles.upcomingIcon} aria-hidden="true">
              <RepeatGlyph />
            </span>
            <span className={styles.upcomingText}>
              <span className={styles.upcomingTitle}>
                {templateTitle(item.rule.template, tagName)}
              </span>
              <span className={styles.upcomingSub}>
                {item.rule.frequency === 'monthly' ? 'Monthly' : 'Yearly'}, adds itself on{' '}
                {shortDate(item.date)}
              </span>
            </span>
            <Amount
              paise={item.rule.template.amountPaise}
              prefix={item.rule.template.kind === 'received' ? '+' : ''}
              className={styles.upcomingAmount}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function RepeatGlyph() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M17 2l4 4-4 4" />
      <path d="M3 11V9a3 3 0 0 1 3-3h15" />
      <path d="M7 22l-4-4 4-4" />
      <path d="M21 13v2a3 3 0 0 1-3 3H3" />
    </svg>
  );
}

/* ---------- Saved (desktop) ---------- */

export function SavedCard({ savedPaise, detail }: { savedPaise: Paise; detail: string | null }) {
  const { accounts } = useSnapshot();
  if (savedPaise === 0 && !accounts.some((a) => a.isSavings)) return null;
  return (
    <div className={styles.saved}>
      <div className={styles.savedText}>
        <p className={styles.savedTitle}>Saved this month</p>
        <p className={styles.savedSub}>{detail ?? 'Nothing moved into savings yet'}</p>
      </div>
      <Amount paise={savedPaise} className={styles.savedAmount} />
    </div>
  );
}
