import { useState, type FormEvent } from 'react';
import { useData, useSnapshot } from '../../data/dataContext';
import { paiseToInput, parseAmount } from '../../domain/money';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { SettingsHeader } from './parts';
import styles from './settings.module.css';
import { useMoney } from '../../ui/money';

export function BudgetPage() {
  const money = useMoney();
  const { store } = useData();
  const { settings } = useSnapshot();
  const [value, setValue] = useState(
    settings.monthlyBudgetPaise ? paiseToInput(settings.monthlyBudgetPaise) : '',
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseAmount(value);
    if (!parsed.ok) {
      setError(
        parsed.reason === 'empty'
          ? 'Enter a monthly amount, or remove the budget.'
          : 'Enter an amount like 30000.',
      );
      setSaved(null);
      return;
    }
    await store.updateSettings({ monthlyBudgetPaise: parsed.paise });
    setError(null);
    setSaved(`Budget set to ${money(parsed.paise)} a month.`);
  }

  return (
    <div className={styles.page}>
      <SettingsHeader title="Monthly budget" back="/accounts" backLabel="Back to Accounts">
        Home shows how much of it you’ve used against how much of the month has gone, and Insights
        shows how much is left per day.
      </SettingsHeader>
      <form className={styles.card} onSubmit={onSubmit} noValidate>
        {saved ? <Notice tone="success" title={saved} /> : null}
        <Field
          label="Budget for each month (₹)"
          inputMode="decimal"
          placeholder="30000"
          value={value}
          error={error}
          onChange={(e) => {
            setValue(e.target.value);
            setSaved(null);
          }}
        />
        <div className={styles.actions}>
          {settings.monthlyBudgetPaise ? (
            <Button
              variant="secondary"
              onClick={() => {
                void store.updateSettings({ monthlyBudgetPaise: null });
                setValue('');
                setSaved('Budget removed.');
              }}
            >
              Remove budget
            </Button>
          ) : null}
          <Button type="submit" className={`${styles.wide} ${styles.compactPrimary}`}>
            Save budget
          </Button>
        </div>
      </form>
    </div>
  );
}
