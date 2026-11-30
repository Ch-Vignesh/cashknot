import { useState, type FormEvent } from 'react';
import { Navigate, Outlet, useNavigate } from 'react-router';
import { useData } from '../../data/dataContext';
import { ACCOUNT_SUGGESTIONS } from '../../db/defaults';
import { parseAmount } from '../../domain/money';
import type { AccountType } from '../../domain/types';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/controls';
import { Field } from '../../ui/Field';
import { LocalDataOffer } from '../move-local/LocalDataOffer';
import styles from './WelcomePage.module.css';

/** Sends a brand-new user (no accounts, no entries, setup not done) to setup first. */
export function FirstRunGate() {
  const { state } = useData();
  const { settings, accounts, entries } = state.data;
  if (!settings.onboarded && accounts.length === 0 && entries.length === 0) {
    return <Navigate to="/welcome" replace />;
  }
  return <Outlet />;
}

/** First run: pick the accounts you pay from and an optional budget. Can be skipped. */
export function WelcomePage() {
  const { store } = useData();
  const navigate = useNavigate();
  const [picked, setPicked] = useState<string[]>(['Cash']);
  const [custom, setCustom] = useState<Array<{ name: string; type: AccountType }>>([]);
  const [customName, setCustomName] = useState('');
  const [budget, setBudget] = useState('');
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const toggle = (name: string) =>
    setPicked((current) =>
      current.includes(name) ? current.filter((n) => n !== name) : [...current, name],
    );

  function addCustom() {
    const name = customName.trim();
    if (!name) return;
    const exists = [...ACCOUNT_SUGGESTIONS, ...custom].some(
      (a) => a.name.toLowerCase() === name.toLowerCase(),
    );
    if (!exists) setCustom((list) => [...list, { name, type: 'bank' }]);
    setPicked((list) => (list.includes(name) ? list : [...list, name]));
    setCustomName('');
  }

  async function finish(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    let monthlyBudgetPaise: number | null = null;
    if (budget.trim()) {
      const parsed = parseAmount(budget);
      if (!parsed.ok) {
        setBudgetError('Enter an amount like 30000, or leave it empty.');
        return;
      }
      monthlyBudgetPaise = parsed.paise;
    }
    setPending(true);
    const options = [...ACCOUNT_SUGGESTIONS, ...custom];
    // Keep the order of the suggestions, so banks come first.
    for (const option of options) {
      if (picked.includes(option.name))
        await store.addAccount({ name: option.name, type: option.type });
    }
    await store.updateSettings({ onboarded: true, monthlyBudgetPaise });
    navigate('/', { replace: true });
  }

  async function skip() {
    await store.updateSettings({ onboarded: true });
    navigate('/', { replace: true });
  }

  return (
    <main id="main" className={styles.page}>
      <title>Set up · CashKnot</title>
      <div className={styles.hero}>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            ₹
          </span>
          <span className={styles.brandName}>CashKnot</span>
        </div>
        <h1 className={styles.headline}>Let’s set up your accounts</h1>
        <p className={styles.lede}>
          Pick where your money comes from when you pay. You can change these any time.
        </p>
      </div>

      <form className={styles.panel} onSubmit={(e) => void finish(e)} noValidate>
        <LocalDataOffer place="welcome" />
        <div className={styles.group}>
          <h2 className={styles.label} id="accounts-label">
            Your banks, cards and wallets
          </h2>
          <div role="group" aria-labelledby="accounts-label" className={styles.chips}>
            {[...ACCOUNT_SUGGESTIONS, ...custom].map((option) => (
              <Chip
                key={option.name}
                pressed={picked.includes(option.name)}
                onClick={() => toggle(option.name)}
              >
                {option.name}
              </Chip>
            ))}
          </div>
          <div className={styles.addRow}>
            <Field
              label="Another account"
              placeholder="Your bank's name"
              value={customName}
              maxLength={60}
              onChange={(e) => setCustomName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustom();
                }
              }}
            />
            <Button variant="secondary" onClick={addCustom}>
              Add
            </Button>
          </div>
          <p className={styles.hint}>
            Google Pay and PhonePe aren’t accounts: they move money out of a bank, so they’re picked
            as “Via” when you add an entry.
          </p>
        </div>

        <Field
          label="Monthly budget (optional, ₹)"
          inputMode="decimal"
          placeholder="30000"
          value={budget}
          error={budgetError}
          onChange={(e) => {
            setBudget(e.target.value);
            setBudgetError(null);
          }}
        />

        <div className={styles.actions}>
          <Button type="submit" block loading={pending} loadingLabel="Setting up…">
            Start using CashKnot
          </Button>
          <Button variant="ghost" block onClick={() => void skip()}>
            Skip for now
          </Button>
        </div>
      </form>
    </main>
  );
}
