import { format } from 'date-fns';
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useData, useLookups } from '../../data/dataContext';
import {
  budgetStatus,
  compareWithPreviousMonth,
  daysInMonthKey,
  entriesInMonth,
  lastMonths,
  moneyInByType,
  monthOf,
  shiftMonth,
  spentByAccount,
  spentByTag,
  subscriptionsPerMonthPaise,
  totals,
} from '../../domain/calc';
import { parseLocalDate } from '../../domain/dates';
import { isRuleActive, nextOccurrence } from '../../domain/repeat';
import { Amount, MonthSwitcher } from '../../ui/controls';
import { PrivacyToggle } from '../../ui/PrivacyToggle';
import { DESKTOP, useMediaQuery } from '../../ui/useMediaQuery';
import {
  monthShort,
  monthTitle,
  monthTitleWithYear,
  RECEIVED_LABELS,
  shortDate,
} from '../entries/describe';
import { FindEntries } from './FindEntries';
import { templateTitle, useTagShares } from '../home/homeData';
import { BudgetBar } from '../home/summary';
import styles from './InsightsPage.module.css';
import { useMoney } from '../../ui/money';

export function InsightsPage() {
  const money = useMoney();
  const { state, today, month, setMonth } = useData();
  const { entries, accounts, repeatRules, settings } = state.data;
  const { accountsById, tagsById } = useLookups();
  const desktop = useMediaQuery(DESKTOP);
  const isCurrent = month === monthOf(today);

  const view = useMemo(() => {
    const inMonth = entriesInMonth(entries, month);
    const sums = totals(inMonth, accounts);
    return {
      inMonth,
      sums,
      budget: budgetStatus(sums.actuallySpentPaise, settings.monthlyBudgetPaise, month, today),
      comparison: compareWithPreviousMonth(entries, accounts, month, today),
      previousTotal: totals(entriesInMonth(entries, shiftMonth(month, -1)), accounts),
      bars: lastMonths(entries, accounts, month, 6),
      byTag: spentByTag(inMonth),
      byAccount: spentByAccount(inMonth),
      moneyIn: moneyInByType(inMonth),
      savingsMoves: inMonth.filter(
        (e) =>
          e.kind === 'transfer' &&
          accountsById.get(e.toAccountId)?.isSavings &&
          !accountsById.get(e.fromAccountId)?.isSavings,
      ),
      subsPerMonth: subscriptionsPerMonthPaise(repeatRules, today),
      subs: repeatRules.filter((r) => r.template.kind === 'spent' && isRuleActive(r, today)),
    };
  }, [entries, accounts, repeatRules, settings.monthlyBudgetPaise, month, today, accountsById]);

  const tagItems = useTagShares(view.byTag);
  const tagName = (id: string | undefined) => (id && tagsById.get(id)?.name) || 'Unknown';
  const previousName = monthTitle(view.comparison.previousMonth, today);
  const thisName = monthShort(month);
  const prevShort = monthShort(view.comparison.previousMonth);
  const lastDay = daysInMonthKey(month);
  const diff = view.comparison.differencePaise;

  return (
    <div className={styles.page}>
      <title>{`Insights, ${monthTitleWithYear(month)} · CashKnot`}</title>
      <header className={styles.header}>
        <h1 className={styles.title}>Insights</h1>
        <div className={styles.headerTools}>
          <MonthSwitcher
            level={2}
            title={format(parseLocalDate(`${month}-01`), 'MMM yyyy')}
            onPrevious={() => setMonth(shiftMonth(month, -1))}
            onNext={() => setMonth(shiftMonth(month, 1))}
          />
          <span className={styles.phoneOnly}>
            <PrivacyToggle />
          </span>
        </div>
      </header>

      <div className={styles.grid}>
        <section className={styles.breakdown} aria-label="Breakdown">
          <div className={styles.line}>
            <span>Spent</span>
            <Amount paise={view.sums.spentPaise} className={styles.lineValue} />
          </div>
          <div className={styles.line}>
            <span>Cashback and refunds</span>
            <Amount
              paise={-view.sums.gotBackPaise}
              className={`${styles.lineValue} ${styles.moneyIn}`}
            />
          </div>
          <div className={styles.dashed} aria-hidden="true" />
          <div className={styles.totalLine}>
            <span>Actually spent</span>
            <Amount paise={view.sums.actuallySpentPaise} className={styles.bigNumber} />
          </div>
          {view.sums.incomePaise > 0 ? (
            <p className={styles.mutedSmall}>
              Income this month: {money(view.sums.incomePaise)}. Shown on its own, never subtracted
              from spending.
            </p>
          ) : null}
        </section>

        <Card title="Saved this month">
          {view.savingsMoves.length === 0 ? (
            <p className={styles.muted}>Nothing moved into a savings account this month.</p>
          ) : (
            <ul className={styles.savedList}>
              {view.savingsMoves.map((e) =>
                e.kind === 'transfer' ? (
                  <li key={e.id} className={styles.savedRow}>
                    <span className={styles.savedTile} aria-hidden="true">
                      {(accountsById.get(e.toAccountId)?.name ?? '?').charAt(0)}
                    </span>
                    <span className={styles.savedText}>
                      <span className={styles.savedTitle}>
                        Moved to {accountsById.get(e.toAccountId)?.name ?? 'savings'}
                      </span>
                      <span className={styles.savedSub}>
                        From {accountsById.get(e.fromAccountId)?.name ?? 'another account'} on{' '}
                        {shortDate(e.date)}
                        {e.repeatRuleId ? ', repeats' : ''}
                      </span>
                    </span>
                    <Amount paise={e.amountPaise} className={styles.savedAmount} />
                  </li>
                ) : null,
              )}
            </ul>
          )}
          <p className={styles.mutedSmall}>
            Transfers between your own accounts are never counted as spending.
          </p>
        </Card>

        <Card title="Money in">
          {view.moneyIn.length === 0 ? (
            <p className={styles.muted}>No money in this month.</p>
          ) : (
            <ul className={styles.accountList}>
              {view.moneyIn.map((row) => (
                <li key={row.type}>
                  <span className={styles.accountName}>
                    {RECEIVED_LABELS[row.type]}
                    <span className={styles.mutedSmall}>
                      {' '}
                      · {row.count} {row.count === 1 ? 'entry' : 'entries'}
                    </span>
                  </span>
                  <Amount
                    paise={row.amountPaise}
                    prefix="+"
                    className={`${styles.tagAmount} ${styles.moneyIn}`}
                  />
                </li>
              ))}
            </ul>
          )}
          <p className={styles.mutedSmall}>
            Cashback and refunds lower what you actually spent. Salary, interest and money from
            family or friends are shown on their own.
          </p>
        </Card>

        <Card title="Budget">
          {view.budget ? (
            <>
              <BudgetBar budget={view.budget} tone="page" />
              <p>
                {view.budget.usedPercent}% of {money(view.budget.budgetPaise)} used
                {view.budget.monthGonePercent === null
                  ? '.'
                  : `, with ${view.budget.monthGonePercent}% of the month gone. ${
                      view.budget.pace === 'on-pace' ? 'You’re on pace.' : 'You’re ahead of pace.'
                    }`}
              </p>
              <p className={styles.muted}>
                {view.budget.leftPaise >= 0
                  ? `${money(view.budget.leftPaise)} left`
                  : `${money(-view.budget.leftPaise)} over budget`}
                {isCurrent && view.budget.leftPerDayPaise !== null && view.budget.leftPaise > 0
                  ? `, about ${money(view.budget.leftPerDayPaise)} a day until ${lastDay} ${thisName}.`
                  : '.'}
              </p>
            </>
          ) : (
            <p className={styles.muted}>
              No monthly budget yet. <Link to="/accounts/budget">Set one</Link> to see your pace.
            </p>
          )}
        </Card>

        <Card title={`Compared with ${previousName}`}>
          <div className={styles.compare}>
            <div>
              <span className={styles.mutedSmall}>
                {view.comparison.throughDay === null
                  ? thisName
                  : `1–${Number(today.slice(8))} ${thisName}`}
              </span>
              <Amount paise={view.comparison.currentPaise} className={styles.compareValue} />
            </div>
            <div>
              <span className={styles.mutedSmall}>
                {view.comparison.throughDay === null
                  ? prevShort
                  : `1–${view.comparison.throughDay} ${prevShort}`}
              </span>
              <Amount
                paise={view.comparison.previousPaise}
                className={`${styles.compareValue} ${styles.muted}`}
              />
            </div>
          </div>
          {view.comparison.previousPaise > 0 ? (
            <p className={diff <= 0 ? styles.pillGood : styles.pillMore}>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {diff <= 0 ? (
                  <path d="M12 5v14M6 13l6 6 6-6" />
                ) : (
                  <path d="M12 19V5M6 11l6-6 6 6" />
                )}
              </svg>
              {diff === 0
                ? 'The same'
                : `${money(Math.abs(diff))} ${diff < 0 ? 'less' : 'more'}, ${view.comparison.percent ?? 0}% ${diff < 0 ? 'lower' : 'higher'}`}
            </p>
          ) : (
            <p className={styles.muted}>Nothing logged in {previousName} to compare with.</p>
          )}
          <p className={styles.mutedSmall}>
            {previousName} in total: {money(view.previousTotal.actuallySpentPaise)}
          </p>
        </Card>

        <Card title="Last 6 months" wide={desktop}>
          <MonthBars
            bars={view.bars}
            budgetPaise={settings.monthlyBudgetPaise}
            current={month}
            isCurrent={isCurrent}
          />
        </Card>

        <Card title="By tag">
          {tagItems.length === 0 ? (
            <p className={styles.muted}>Nothing spent this month.</p>
          ) : (
            <ul className={styles.tagList}>
              {tagItems.map((item) => (
                <li key={item.id}>
                  <span className={styles.tagName}>
                    <span
                      className={styles.dot}
                      style={{ background: item.color }}
                      aria-hidden="true"
                    />
                    {item.name}
                  </span>
                  <span className={styles.tagTrack} aria-hidden="true">
                    <span
                      style={{
                        width: `${Math.max(3, (item.amountPaise / (tagItems[0]?.amountPaise || 1)) * 100)}%`,
                        background: item.color,
                      }}
                    />
                  </span>
                  <Amount paise={item.amountPaise} className={styles.tagAmount} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="By account">
          {view.byAccount.length === 0 ? (
            <p className={styles.muted}>Nothing spent this month.</p>
          ) : (
            <>
              <div className={styles.ribbon} aria-hidden="true">
                {view.byAccount.map((share) => (
                  <span
                    key={share.id}
                    style={{
                      flex: `${share.amountPaise} 1 0px`,
                      background: accountsById.get(share.id)?.color ?? 'var(--tag-unknown)',
                    }}
                  />
                ))}
              </div>
              <ul className={styles.accountList}>
                {view.byAccount.map((share) => (
                  <li key={share.id}>
                    <span
                      className={styles.dot}
                      style={{
                        background: accountsById.get(share.id)?.color ?? 'var(--tag-unknown)',
                      }}
                      aria-hidden="true"
                    />
                    <span className={styles.accountName}>
                      {accountsById.get(share.id)?.name ?? 'Unknown account'}
                    </span>
                    <Amount paise={share.amountPaise} className={styles.tagAmount} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        <FindEntries entries={view.inMonth} today={today} wide={desktop} />

        <Card
          title="Subscriptions"
          action={<span className={styles.subsTotal}>{money(view.subsPerMonth)} a month</span>}
        >
          {view.subs.length === 0 ? (
            <p className={styles.muted}>
              No subscriptions yet. Set Repeat to Monthly or Yearly when you add one.
            </p>
          ) : (
            <ul className={styles.subs}>
              {view.subs.map((rule) => {
                const next = nextOccurrence(rule, today);
                const perMonth = Math.round(rule.template.amountPaise / 12 / 100) * 100;
                return (
                  <li key={rule.id}>
                    <span className={styles.subText}>
                      <span className={styles.subTitle}>
                        {templateTitle(rule.template, tagName)}
                      </span>
                      <span className={styles.subSub}>
                        {rule.frequency === 'monthly' ? 'Monthly' : 'Yearly'}
                        {next ? `, next on ${shortDate(next)}` : ''}
                        {rule.frequency === 'yearly' ? `, about ${money(perMonth)} a month` : ''}
                      </span>
                    </span>
                    <Amount paise={rule.template.amountPaise} className={styles.subAmount} />
                  </li>
                );
              })}
            </ul>
          )}
          <Link to="/accounts/subscriptions" className={styles.manage}>
            Manage subscriptions
          </Link>
        </Card>
      </div>
    </div>
  );
}

function Card({
  title,
  action,
  wide,
  children,
}: {
  title: string;
  action?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`${styles.card} ${wide ? styles.wide : ''}`}>
      <div className={styles.cardHeader}>
        <h2 className={styles.cardTitle}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const CHART_HEIGHT = 170;
const TOP_ROOM = 30;

function MonthBars({
  bars,
  budgetPaise,
  current,
  isCurrent,
}: {
  bars: ReadonlyArray<{ month: string; actuallySpentPaise: number }>;
  budgetPaise: number | null;
  current: string;
  isCurrent: boolean;
}) {
  const money = useMoney();
  const max = Math.max(1, budgetPaise ?? 0, ...bars.map((b) => b.actuallySpentPaise));
  const scale = (value: number) => Math.max(0, (value / max) * (CHART_HEIGHT - TOP_ROOM));
  const label =
    'Actually spent per month: ' +
    bars
      .map(
        (b) =>
          `${format(parseLocalDate(`${b.month}-01`), 'MMMM')}${b.month === current && isCurrent ? ' so far' : ''} ${money.spoken(b.actuallySpentPaise)}`,
      )
      .join(', ') +
    (budgetPaise ? `. Budget ${money.spoken(budgetPaise)}.` : '.');

  return (
    <div role="img" aria-label={label} className={styles.chart}>
      <div className={styles.plot} style={{ height: CHART_HEIGHT }}>
        {budgetPaise ? (
          <>
            <span
              className={styles.budgetLine}
              style={{ bottom: scale(budgetPaise) }}
              aria-hidden="true"
            />
            <span
              className={styles.budgetLabel}
              style={{ bottom: scale(budgetPaise) + 4 }}
              aria-hidden="true"
            >
              {money.compact(budgetPaise)} budget
            </span>
          </>
        ) : null}
        {bars.map((bar) => {
          const now = bar.month === current;
          return (
            <div key={bar.month} className={styles.barColumn} aria-hidden="true">
              <span className={now ? styles.barValueNow : styles.barValue}>
                {money.compact(bar.actuallySpentPaise)}
              </span>
              <span
                className={now ? styles.barNow : styles.bar}
                style={{ height: Math.max(2, scale(bar.actuallySpentPaise)) }}
              />
            </div>
          );
        })}
      </div>
      <div className={styles.barNames} aria-hidden="true">
        {bars.map((bar) => (
          <span key={bar.month}>{monthShort(bar.month)}</span>
        ))}
      </div>
    </div>
  );
}
