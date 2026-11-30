import { format } from 'date-fns';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { needsBackupReminder } from '../../data/backup';
import { useData, useLookups } from '../../data/dataContext';
import { useAuth } from '../auth/authContext';
import { Notice } from '../../ui/Notice';
import { sampleSnapshot } from '../../data/sampleSnapshot';
import {
  budgetStatus,
  compareWithPreviousMonth,
  entriesInMonth,
  shiftMonth,
  spentByTag,
  topWithOther,
  totals,
} from '../../domain/calc';
import { parseLocalDate } from '../../domain/dates';
import { upcomingOccurrences } from '../../domain/repeat';
import { Button } from '../../ui/Button';
import { Amount, MonthSwitcher } from '../../ui/controls';
import { AccountsIcon, PlusIcon } from '../../ui/icons';
import { Avatar } from '../../ui/Avatar';
import { greeting } from '../../domain/profile';
import { LocalDataOffer } from '../move-local/LocalDataOffer';
import { PrivacyToggle } from '../../ui/PrivacyToggle';
import { dismissInstall, install, useCanInstall } from '../../ui/installPrompt';
import { DESKTOP, useMediaQuery } from '../../ui/useMediaQuery';
import { monthTitle, monthTitleWithYear, shortDate } from '../entries/describe';
import { EditorLink } from '../entries/EditorLink';
import { EntryForm } from '../entries/EntryForm';
import { DayGroups, EntryTable } from '../entries/EntryList';
import { comparisonText } from './homeData';
import { BudgetBar, ComingUp, SavedCard, WhereItWent } from './summary';
import styles from './HomePage.module.css';
import { useMoney } from '../../ui/money';

export function HomePage() {
  const money = useMoney();
  const { state, store, today, month, setMonth } = useData();
  const { accountsById } = useLookups();
  const { entries, accounts, repeatRules, settings } = state.data;
  const desktop = useMediaQuery(DESKTOP);
  const { configured, user } = useAuth();
  const canInstall = useCanInstall();
  // Spec: while data lives only in this browser, nudge for a backup now and then.
  const remindBackup = useMemo(
    () => !configured && needsBackupReminder(state.data),
    [configured, state.data],
  );

  const view = useMemo(() => {
    const inMonth = entriesInMonth(entries, month);
    const sums = totals(inMonth, accounts);
    const savedTransfer = inMonth.find(
      (e) =>
        e.kind === 'transfer' &&
        accountsById.get(e.toAccountId)?.isSavings &&
        !accountsById.get(e.fromAccountId)?.isSavings,
    );
    return {
      inMonth,
      sums,
      budget: budgetStatus(sums.actuallySpentPaise, settings.monthlyBudgetPaise, month, today),
      comparison: comparisonText(
        compareWithPreviousMonth(entries, accounts, month, today),
        today,
        money,
      ),
      ribbon: topWithOther(spentByTag(inMonth)),
      upcoming: upcomingOccurrences(repeatRules, entries, today, 30),
      savedDetail:
        savedTransfer && savedTransfer.kind === 'transfer'
          ? `${accountsById.get(savedTransfer.fromAccountId)?.name ?? ''} to ${
              accountsById.get(savedTransfer.toAccountId)?.name ?? ''
            }, ${shortDate(savedTransfer.date)}`
          : null,
    };
  }, [
    entries,
    accounts,
    repeatRules,
    settings.monthlyBudgetPaise,
    month,
    today,
    accountsById,
    money,
  ]);

  const hasAnyEntries = entries.some((e) => e.deletedAt === null);
  const empty = view.inMonth.length === 0;
  const title = desktop ? monthTitleWithYear(month) : monthTitle(month, today);
  const switcher = (tone: 'light' | 'dark') => (
    <MonthSwitcher
      title={title}
      tone={tone}
      size={desktop ? 'lg' : 'md'}
      onPrevious={() => setMonth(shiftMonth(month, -1))}
      onNext={() => setMonth(shiftMonth(month, 1))}
    />
  );

  const mainCard = (
    <section className={styles.mainCard} aria-label="This month">
      {desktop ? null : (
        <div className={styles.cardTop}>
          {switcher('light')}
          <div className={styles.cardActions}>
            <PrivacyToggle tone="card" />
            <Link to="/accounts" className={styles.settingsLink} aria-label="Accounts">
              <AccountsIcon size={22} />
            </Link>
          </div>
        </div>
      )}

      {empty ? (
        <div className={styles.invite}>
          <p className={styles.inviteTitle}>
            {hasAnyEntries
              ? `Nothing logged in ${monthTitle(month, today)}`
              : 'Start with your first entry'}
          </p>
          <p className={styles.cardMuted}>
            Log what you spent, what came back, or money moved between accounts. Every figure here
            fills in as you go.
          </p>
          <EditorLink target={{}} className={styles.inviteButton}>
            <PlusIcon size={20} />
            {hasAnyEntries ? 'Add an entry' : 'Add your first entry'}
          </EditorLink>
        </div>
      ) : (
        <>
          <div className={styles.headline}>
            <p className={styles.cardMuted}>Actually spent</p>
            <p className={styles.bigAmount}>
              <Amount paise={view.sums.actuallySpentPaise} />
            </p>
            <p className={styles.cardSub}>
              {view.sums.gotBackPaise > 0
                ? `${money(view.sums.spentPaise)} spent, ${money(view.sums.gotBackPaise)} back from cashback and refunds`
                : `${money(view.sums.spentPaise)} spent, nothing back from cashback or refunds yet`}
            </p>
          </div>

          {view.budget ? (
            <div className={styles.budget}>
              <BudgetBar budget={view.budget} />
              <div className={styles.budgetLabels}>
                <span>
                  {view.budget.usedPercent}% of {money(view.budget.budgetPaise)} budget
                </span>
                {view.budget.dayOfMonth === null ? null : (
                  <span>
                    Day {view.budget.dayOfMonth} of {view.budget.daysInMonth}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <Link to="/accounts/budget" className={styles.setBudget}>
              Set a monthly budget to see your pace
            </Link>
          )}

          {view.comparison ? (
            <p className={styles.pill}>
              <ArrowGlyph down={view.comparison.includes('less')} />
              {view.comparison}
            </p>
          ) : null}
        </>
      )}
    </section>
  );

  return (
    <div className={styles.page}>
      <title>{`${monthTitleWithYear(month)} · CashKnot`}</title>

      {desktop ? (
        <header className={styles.desktopHeader}>
          {switcher('dark')}
          <p className={styles.muted}>
            {user?.name ? `${greeting(user.name)}. ` : ''}Today is{' '}
            {format(parseLocalDate(today), 'EEEE, d MMM')}
          </p>
        </header>
      ) : (
        <div className={styles.greetingRow}>
          <p className={styles.greeting}>{greeting(user?.name)}</p>
          <Link to="/profile" className={styles.profileLink} aria-label="Profile and settings">
            <Avatar name={user?.name} email={user?.email} size="sm" />
          </Link>
        </div>
      )}

      <LocalDataOffer place="home" />

      {canInstall && entries.filter((e) => e.deletedAt === null).length >= 3 ? (
        <Notice tone="info" title="Install CashKnot">
          <p>Open it from your home screen or desktop like any app, even without internet.</p>
          <div className={styles.noticeActions}>
            <Button className={styles.noticeButton} onClick={() => void install()}>
              Install
            </Button>
            <Button variant="ghost" onClick={dismissInstall}>
              Not now
            </Button>
          </div>
        </Notice>
      ) : null}

      {remindBackup ? (
        <Notice tone="info" title="Time for a backup">
          <p>
            Your entries live only in this browser.{' '}
            <Link to="/accounts/backup">Download a backup</Link> so nothing is lost if the browser
            clears its data.
          </p>
        </Notice>
      ) : null}

      <div className={styles.cards}>
        {mainCard}
        {empty ? null : <WhereItWent shares={view.ribbon} className={styles.whiteCard} />}
        {view.upcoming.length > 0 || desktop ? (
          <div className={styles.stackCards}>
            {view.upcoming.length > 0 ? (
              <ComingUp items={view.upcoming} className={styles.softCard} />
            ) : null}
            {desktop ? (
              <SavedCard savedPaise={view.sums.savedPaise} detail={view.savedDetail} />
            ) : null}
          </div>
        ) : null}
      </div>

      {!hasAnyEntries ? (
        <div className={styles.sample}>
          <p className={styles.muted}>Want to look around first?</p>
          <Button
            variant="ghost"
            onClick={() => {
              if (window.confirm('Load sample data? You can delete it later in Backup and data.')) {
                void store.importSnapshot(sampleSnapshot(), 'replace');
              }
            }}
          >
            Explore with sample data
          </Button>
        </div>
      ) : null}

      {desktop ? (
        <div className={styles.desktopRow}>
          <section className={styles.entriesCard} aria-labelledby="entries-heading">
            <div className={styles.entriesHeader}>
              <h2 id="entries-heading" className={styles.sectionTitle}>
                Entries
              </h2>
              <span className={styles.muted}>{view.inMonth.length} this month, newest first</span>
            </div>
            {empty ? (
              <p className={styles.entriesEmpty}>Nothing logged this month yet.</p>
            ) : (
              <EntryTable entries={view.inMonth} caption={`${monthTitleWithYear(month)} entries`} />
            )}
          </section>
          <QuickAdd />
        </div>
      ) : empty ? null : (
        <section aria-label="Entries">
          <DayGroups entries={view.inMonth} today={today} />
        </section>
      )}

      {desktop ? null : (
        <EditorLink target={{}} className={styles.fab}>
          <PlusIcon size={26} />
          Add
        </EditorLink>
      )}
    </div>
  );
}

function QuickAdd() {
  return (
    <section id="quick-add" className={styles.quickAdd} aria-labelledby="quick-add-heading">
      <div className={styles.entriesHeader}>
        <h2 id="quick-add-heading" className={styles.sectionTitle}>
          Quick add
        </h2>
        <span className={styles.mutedSmall}>Press N to jump here</span>
      </div>
      <EntryForm variant="compact" amountRef={(node) => node?.setAttribute('data-quick-add', '')} />
    </section>
  );
}

function ArrowGlyph({ down }: { down: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--budget-fill)"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {down ? <path d="M12 5v14M6 13l6 6 6-6" /> : <path d="M12 19V5M6 11l6-6 6 6" />}
    </svg>
  );
}
