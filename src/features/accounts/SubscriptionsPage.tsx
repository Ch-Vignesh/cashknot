import { useState } from 'react';
import { useData, useLookups, useSnapshot } from '../../data/dataContext';
import { subscriptionsPerMonthPaise } from '../../domain/calc';
import { paiseToInput, parseAmount } from '../../domain/money';
import { nextOccurrence, stopRule, updateRule } from '../../domain/repeat';
import type { RepeatRule } from '../../domain/types';
import { Button } from '../../ui/Button';
import { Amount } from '../../ui/controls';
import { Field } from '../../ui/Field';
import { ordinal, shortDate } from '../entries/describe';
import { templateTitle } from '../home/homeData';
import { SettingsHeader } from './parts';
import styles from './settings.module.css';
import { useMoney } from '../../ui/money';

export function SubscriptionsPage() {
  const money = useMoney();
  const { today } = useData();
  const { repeatRules } = useSnapshot();
  const { tagsById, accountsById } = useLookups();
  const [openId, setOpenId] = useState<string | null>(null);
  const tagName = (id: string | undefined) => (id && tagsById.get(id)?.name) || 'Unknown';

  const ended = (r: RepeatRule) => r.endDate !== null && r.endDate < today;
  const current = repeatRules.filter((r) => !ended(r));
  const stopped = repeatRules.filter(ended);

  const describe = (rule: RepeatRule) => {
    const schedule =
      rule.frequency === 'monthly'
        ? `Monthly on the ${ordinal(rule.dayOfMonth)}`
        : `Yearly on ${rule.dayOfMonth} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][(rule.month ?? 1) - 1]}`;
    if (rule.paused) return `${schedule} · Paused`;
    if (ended(rule)) return `${schedule} · Stopped on ${shortDate(rule.endDate as string)}`;
    const next = nextOccurrence(rule, today);
    const t = rule.template;
    const account =
      t.kind === 'transfer'
        ? `${accountsById.get(t.fromAccountId)?.name ?? ''} to ${accountsById.get(t.toAccountId)?.name ?? ''}`
        : (accountsById.get(t.accountId)?.name ?? '');
    return `${schedule}, ${account}${next ? ` · next on ${shortDate(next)}` : ''}`;
  };

  const row = (rule: RepeatRule) => {
    const open = openId === rule.id;
    return (
      <li key={rule.id}>
        <button
          type="button"
          className={styles.rowButton}
          aria-expanded={open}
          onClick={() => setOpenId(open ? null : rule.id)}
        >
          <span className={styles.rowText}>
            <span className={styles.name}>
              <span>{templateTitle(rule.template, tagName)}</span>
              {rule.paused ? <span className={styles.badgeMuted}>Paused</span> : null}
              {rule.template.kind === 'transfer' ? (
                <span className={styles.badge}>Transfer</span>
              ) : null}
            </span>
            <span className={styles.sub}>{describe(rule)}</span>
          </span>
          <span className={styles.rowEnd}>
            <Amount paise={rule.template.amountPaise} className={styles.amount} />
            <span className={styles.caption}>
              {rule.frequency === 'monthly' ? 'a month' : 'a year'}
            </span>
          </span>
        </button>
        {open ? <EditRule rule={rule} onClose={() => setOpenId(null)} /> : null}
      </li>
    );
  };

  return (
    <div className={styles.page}>
      <SettingsHeader title="Subscriptions" back="/accounts" backLabel="Back to Accounts">
        Everything that repeats: subscriptions, salary, savings transfers. Each one adds a real
        entry on its day. Spending ones cost {money(subscriptionsPerMonthPaise(repeatRules, today))}{' '}
        a month.
      </SettingsHeader>

      {current.length === 0 ? (
        <p className={styles.muted}>
          Nothing repeats yet. When you add an entry, set Repeat to Monthly or Yearly.
        </p>
      ) : (
        <ul className={styles.list}>{current.map(row)}</ul>
      )}

      {stopped.length > 0 ? (
        <section className={styles.group} aria-label="Stopped">
          <h2 className={styles.groupTitle}>Stopped</h2>
          <ul className={styles.list}>{stopped.map(row)}</ul>
        </section>
      ) : null}
    </div>
  );
}

function EditRule({ rule, onClose }: { rule: RepeatRule; onClose: () => void }) {
  const { store, today } = useData();
  const [amount, setAmount] = useState(paiseToInput(rule.template.amountPaise));
  const [title, setTitle] = useState(rule.template.title);
  const [day, setDay] = useState(String(rule.dayOfMonth));
  const [error, setError] = useState<string | null>(null);
  const stoppedRule = rule.endDate !== null && rule.endDate < today;

  async function save() {
    const parsed = parseAmount(amount);
    const dayNumber = Number(day);
    if (!parsed.ok) return setError('Enter an amount like 199 or 199.50.');
    if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 31)
      return setError('Pick a day from 1 to 31.');
    await store.saveRepeatRule(
      updateRule(rule, {
        template: { ...rule.template, amountPaise: parsed.paise, title: title.trim() },
        dayOfMonth: dayNumber,
      }),
    );
    onClose();
  }

  async function togglePause() {
    // Resuming starts again from today, so the paused months aren't back-filled.
    const next = rule.paused
      ? { ...rule, paused: false, startDate: rule.startDate > today ? rule.startDate : today }
      : updateRule(rule, { paused: true });
    await store.saveRepeatRule(next);
    onClose();
  }

  async function stop() {
    if (!window.confirm('Stop this repeat? Past entries stay; nothing new will be added.')) return;
    await store.saveRepeatRule(stopRule(rule, today));
    onClose();
  }

  return (
    <div className={styles.edit}>
      <p className={styles.mutedSmall}>
        Changes apply to entries added from now on. Past entries stay as they are.
      </p>
      <Field
        label="Amount (₹)"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />
      <Field
        label="Title"
        value={title}
        maxLength={120}
        onChange={(e) => setTitle(e.target.value)}
      />
      <Field
        label="Day of the month"
        inputMode="numeric"
        value={day}
        hint="31 falls on the last day in shorter months."
        onChange={(e) => setDay(e.target.value)}
      />
      {error ? <p className={styles.danger}>{error}</p> : null}
      <div className={styles.actions}>
        {stoppedRule ? null : (
          <>
            <Button variant="secondary" onClick={() => void togglePause()}>
              {rule.paused ? 'Resume' : 'Pause'}
            </Button>
            <Button variant="secondary" className={styles.danger} onClick={() => void stop()}>
              Stop
            </Button>
          </>
        )}
        <Button className={`${styles.wide} ${styles.compactPrimary}`} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </div>
  );
}
