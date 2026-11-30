import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useData, useSnapshot } from '../../data/dataContext';
import { accountMonthFigures, entriesInMonth, monthOf, type AccountMonth } from '../../domain/calc';
import { isRuleActive } from '../../domain/repeat';
import type { Account, AccountType, WeekStartsOn } from '../../domain/types';
import { Button } from '../../ui/Button';
import { Amount, Chip } from '../../ui/controls';
import { Field } from '../../ui/Field';
import { ChevronRightIcon, CloseIcon, PlusIcon } from '../../ui/icons';
import { AccountSection } from '../auth/AccountSection';
import { ACCOUNT_TYPE_LABELS } from '../entries/entryText';
import { ColorPicker, SettingsHeader } from './parts';
import styles from './settings.module.css';
import { useMoney, type Money } from '../../ui/money';
import {
  setHideAmounts,
  setTheme,
  useHideAmounts,
  useTheme,
  type ThemeChoice,
} from '../../ui/preferences';

const GROUPS: ReadonlyArray<{ title: string; types: AccountType[] }> = [
  { title: 'Bank accounts', types: ['bank'] },
  { title: 'Credit cards and pay later', types: ['credit', 'paylater'] },
  { title: 'Wallets', types: ['wallet'] },
  { title: 'Cash', types: ['cash'] },
];

/** Ink text on the light palette colors; white only on the primary purple. */
const tileTextClass = (color: string, darkClass: string | undefined) =>
  color.toUpperCase() === '#3D2BE8' ? darkClass : undefined;

const TYPES: readonly AccountType[] = ['bank', 'credit', 'paylater', 'wallet', 'cash'];

function accountSub(account: Account, f: AccountMonth, money: Money): string {
  if (account.type === 'bank') {
    if (account.isSavings && f.movedInPaise > 0) return `${money(f.movedInPaise)} moved in`;
    if (f.movedOutPaise > 0) return `${money(f.movedOutPaise)} moved out`;
    return account.isSavings ? 'Savings account' : 'Bank account';
  }
  if (account.type === 'credit' || account.type === 'paylater') {
    return f.movedInPaise > 0
      ? `${money(f.movedInPaise)} bill paid`
      : ACCOUNT_TYPE_LABELS[account.type];
  }
  if (account.type === 'wallet') {
    if (f.receivedPaise > 0) return `${money(f.receivedPaise)} came in`;
    if (f.movedInPaise > 0) return `${money(f.movedInPaise)} topped up`;
    return 'Wallet';
  }
  return 'Cash in hand';
}

export function AccountsPage() {
  const money = useMoney();
  const theme = useTheme();
  const hideAmounts = useHideAmounts();
  const { store, today } = useData();
  const { accounts, entries, tags, repeatRules, settings } = useSnapshot();
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const month = monthOf(today);

  const figures = useMemo(
    () => accountMonthFigures(entriesInMonth(entries, month), accounts, month),
    [entries, accounts, month],
  );
  const sorted = [...accounts].sort((a, b) => a.sortOrder - b.sortOrder);
  const active = sorted.filter((a) => !a.archived);
  const archived = sorted.filter((a) => a.archived);
  const activeTagCount = tags.filter((t) => !t.archived).length;
  const activeRules = repeatRules.filter((r) => isRuleActive(r, today)).length;

  const renderRow = (account: Account) => {
    const f = figures.get(account.id) ?? {
      spentPaise: 0,
      receivedPaise: 0,
      movedInPaise: 0,
      movedOutPaise: 0,
      savedPaise: 0,
    };
    const open = openId === account.id;
    return (
      <li key={account.id}>
        <button
          type="button"
          className={styles.rowButton}
          aria-expanded={open}
          onClick={() => setOpenId(open ? null : account.id)}
        >
          <span
            className={`${styles.tile} ${tileTextClass(account.color, styles.tileDark) ?? ''}`}
            style={{ background: account.color }}
            aria-hidden="true"
          >
            {account.type === 'cash' ? '₹' : account.name.charAt(0).toUpperCase()}
          </span>
          <span className={styles.rowText}>
            <span className={styles.name}>
              <span>{account.name}</span>
              {account.isSavings ? <span className={styles.badge}>Savings</span> : null}
              {account.archived ? <span className={styles.badgeMuted}>Archived</span> : null}
            </span>
            <span className={styles.sub}>{accountSub(account, f, money)}</span>
          </span>
          <span className={styles.rowEnd}>
            {account.isSavings ? (
              <>
                <Amount
                  paise={f.savedPaise}
                  prefix={f.savedPaise > 0 ? '+' : ''}
                  className={`${styles.amount} ${f.savedPaise > 0 ? styles.amountIn : ''}`}
                />
                <span className={styles.caption}>saved</span>
              </>
            ) : (
              <>
                <Amount paise={f.spentPaise} className={styles.amount} />
                <span className={styles.caption}>spent</span>
              </>
            )}
          </span>
        </button>
        {open ? (
          <EditAccount account={account} accounts={accounts} onClose={() => setOpenId(null)} />
        ) : null}
      </li>
    );
  };

  return (
    <div className={`${styles.page} ${styles.pageWide}`}>
      <SettingsHeader title="Accounts">
        Pick one of these whenever you add an entry. Money moved between them is never counted as
        spending.
      </SettingsHeader>
      <div className={styles.columns}>
        <div className={styles.column}>
          {active.length === 0 ? (
            <p className={styles.muted}>
              No accounts yet. Add the bank accounts, cards and wallets you pay from.
            </p>
          ) : null}

          {GROUPS.map((group) => {
            const items = active.filter((a) => group.types.includes(a.type));
            if (items.length === 0) return null;
            return (
              <section key={group.title} className={styles.group} aria-label={group.title}>
                <h2 className={styles.groupTitle}>{group.title}</h2>
                <ul className={styles.list}>{items.map(renderRow)}</ul>
              </section>
            );
          })}

          {archived.length > 0 ? (
            <section className={styles.group}>
              <button
                type="button"
                className={styles.disclosure}
                aria-expanded={showArchived}
                onClick={() => setShowArchived((v) => !v)}
              >
                {showArchived ? 'Hide' : 'Show'} archived accounts ({archived.length})
              </button>
              {showArchived ? <ul className={styles.list}>{archived.map(renderRow)}</ul> : null}
            </section>
          ) : null}

          {adding ? (
            <NewAccountCard accounts={accounts} onClose={() => setAdding(false)} />
          ) : (
            <button
              type="button"
              className={styles.addButton}
              aria-expanded={false}
              onClick={() => setAdding(true)}
            >
              <PlusIcon size={20} />
              Add account
            </button>
          )}
        </div>
        <div className={styles.column}>
          <PaymentApps
            apps={settings.paymentApps}
            onChange={(paymentApps) => void store.updateSettings({ paymentApps })}
          />

          <section className={styles.group} aria-labelledby="more-settings">
            <h2 id="more-settings" className={styles.groupTitle}>
              More settings
            </h2>
            <ul className={styles.list}>
              <li>
                <Link to="/accounts/tags" className={styles.settingRow}>
                  <span className={styles.settingLabel}>Tags</span>
                  <span className={styles.settingValue}>{activeTagCount} tags</span>
                  <ChevronRightIcon size={18} className={styles.chevron} />
                </Link>
              </li>
              <li>
                <Link to="/accounts/budget" className={styles.settingRow}>
                  <span className={styles.settingLabel}>Monthly budget</span>
                  <span className={styles.settingValue}>
                    {settings.monthlyBudgetPaise ? money(settings.monthlyBudgetPaise) : 'Not set'}
                  </span>
                  <ChevronRightIcon size={18} className={styles.chevron} />
                </Link>
              </li>
              <li>
                <Link to="/accounts/subscriptions" className={styles.settingRow}>
                  <span className={styles.settingLabel}>Subscriptions</span>
                  <span className={styles.settingValue}>{activeRules} active</span>
                  <ChevronRightIcon size={18} className={styles.chevron} />
                </Link>
              </li>
              <li>
                <Link to="/accounts/backup" className={styles.settingRow}>
                  <span className={styles.settingLabel}>Backup and data</span>
                  <span className={styles.settingValue}>CSV or JSON</span>
                  <ChevronRightIcon size={18} className={styles.chevron} />
                </Link>
              </li>
              <li>
                <label className={styles.settingRow}>
                  <span className={styles.settingLabel}>Appearance</span>
                  <select
                    className={styles.inlineSelect}
                    value={theme}
                    onChange={(e) => setTheme(e.target.value as ThemeChoice)}
                  >
                    <option value="system">Match this device</option>
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                  </select>
                </label>
              </li>
              <li>
                <label className={styles.settingRow}>
                  <span className={styles.settingLabel}>Hide amounts on this device</span>
                  <input
                    type="checkbox"
                    className={styles.toggle}
                    checked={hideAmounts}
                    onChange={(e) => setHideAmounts(e.target.checked)}
                  />
                </label>
              </li>
              <li>
                <label className={styles.settingRow}>
                  <span className={styles.settingLabel}>Weeks start on</span>
                  <select
                    className={styles.inlineSelect}
                    value={settings.weekStartsOn}
                    onChange={(e) =>
                      void store.updateSettings({
                        weekStartsOn: Number(e.target.value) as WeekStartsOn,
                      })
                    }
                  >
                    <option value={0}>Sunday</option>
                    <option value={1}>Monday</option>
                  </select>
                </label>
              </li>
              <li>
                <label className={styles.settingRow}>
                  <span className={styles.settingLabel}>
                    Keyboard shortcuts: N for a new entry, H to hide amounts
                  </span>
                  <input
                    type="checkbox"
                    className={styles.toggle}
                    checked={settings.shortcutsEnabled}
                    onChange={(e) =>
                      void store.updateSettings({ shortcutsEnabled: e.target.checked })
                    }
                  />
                </label>
              </li>
            </ul>
          </section>

          <AccountSection />
        </div>
      </div>
    </div>
  );
}

function EditAccount({
  account,
  accounts,
  onClose,
}: {
  account: Account;
  accounts: readonly Account[];
  onClose: () => void;
}) {
  const { store } = useData();
  const [name, setName] = useState(account.name);
  const [color, setColor] = useState(account.color);
  const [isSavings, setIsSavings] = useState(account.isSavings);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) return setError('Give the account a name.');
    if (
      accounts.some((a) => a.id !== account.id && a.name.toLowerCase() === trimmed.toLowerCase())
    ) {
      return setError(`You already have an account called ${trimmed}.`);
    }
    await store.saveAccount({ ...account, name: trimmed, color, isSavings });
    onClose();
  }

  async function toggleArchive() {
    await store.saveAccount({ ...account, archived: !account.archived });
    onClose();
  }

  const used = store.isAccountUsed(account.id);
  async function remove() {
    if (!window.confirm(`Delete ${account.name}? Nothing uses it yet, so nothing else changes.`))
      return;
    await store.deleteAccount(account.id);
    onClose();
  }

  return (
    <div className={styles.edit}>
      <Field
        label="Name"
        value={name}
        maxLength={60}
        error={error}
        onChange={(e) => setName(e.target.value)}
      />
      <div>
        <p className={styles.label}>Color</p>
        <ColorPicker value={color} onChange={setColor} />
      </div>
      {account.type === 'bank' ? (
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={isSavings}
            onChange={(e) => setIsSavings(e.target.checked)}
          />
          Savings account: money moved in counts as saved
        </label>
      ) : null}
      <p className={styles.mutedSmall}>
        {account.archived
          ? 'Archived accounts are hidden from pickers. Old entries still show their name.'
          : used
            ? 'This account is used by entries, so it can’t be deleted. Archiving hides it from pickers and keeps old entries.'
            : 'Nothing uses this account yet, so it can be deleted.'}
      </p>
      <div className={styles.actions}>
        {used ? (
          <Button variant="secondary" onClick={() => void toggleArchive()}>
            {account.archived ? 'Unarchive' : 'Archive'}
          </Button>
        ) : (
          <Button variant="secondary" className={styles.danger} onClick={() => void remove()}>
            Delete
          </Button>
        )}
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button className={`${styles.wide} ${styles.compactPrimary}`} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </div>
  );
}

function NewAccountCard({
  accounts,
  onClose,
}: {
  accounts: readonly Account[];
  onClose: () => void;
}) {
  const { store } = useData();
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [isSavings, setIsSavings] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    const trimmed = name.trim();
    if (!trimmed) return setError('Give the account a name.');
    if (accounts.some((a) => a.name.toLowerCase() === trimmed.toLowerCase())) {
      return setError(`You already have an account called ${trimmed}.`);
    }
    await store.addAccount({ name: trimmed, type, isSavings });
    onClose();
  }

  return (
    <section className={styles.card} aria-label="New account">
      <Field
        label="Account name"
        placeholder="HDFC, Paytm Wallet, Kotak…"
        value={name}
        maxLength={60}
        error={error}
        autoFocus
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void add();
        }}
      />
      <div role="group" aria-labelledby="new-account-type" className={styles.group}>
        <p id="new-account-type" className={styles.label}>
          Type
        </p>
        <div className={styles.chips}>
          {TYPES.map((t) => (
            <Chip key={t} pressed={type === t} onClick={() => setType(t)}>
              {ACCOUNT_TYPE_LABELS[t]}
            </Chip>
          ))}
        </div>
      </div>
      {type === 'bank' ? (
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={isSavings}
            onChange={(e) => setIsSavings(e.target.checked)}
          />
          This is a savings account. Money moved in counts as saved.
        </label>
      ) : null}
      <div className={styles.actions}>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button className={`${styles.wide} ${styles.compactPrimary}`} onClick={() => void add()}>
          Add account
        </Button>
      </div>
    </section>
  );
}

function PaymentApps({
  apps,
  onChange,
}: {
  apps: readonly string[];
  onChange: (apps: string[]) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    const trimmed = name.trim();
    if (!trimmed) return setError('Give the app a name.');
    if (apps.some((a) => a.toLowerCase() === trimmed.toLowerCase()))
      return setError(`${trimmed} is already in the list.`);
    onChange([...apps, trimmed]);
    setName('');
    setError(null);
    setAdding(false);
  };

  return (
    <section className={styles.softBox} aria-labelledby="payment-apps">
      <h2 id="payment-apps" className={styles.softTitle}>
        Payment apps
      </h2>
      <p className={styles.softText}>
        Google Pay and PhonePe move money out of a bank account, so they’re not accounts. Pick the
        bank as “Paid from” and the app as “Via”.
      </p>
      <div className={styles.chips}>
        {apps.map((app) => (
          <span key={app} className={styles.appChip}>
            {app}
            <button
              type="button"
              className={styles.removeApp}
              aria-label={`Remove ${app}`}
              onClick={() => onChange(apps.filter((a) => a !== app))}
            >
              <CloseIcon size={16} />
            </button>
          </span>
        ))}
        {adding ? null : (
          <button
            type="button"
            className={styles.addButton}
            style={{ minHeight: 40, padding: '0 14px', borderRadius: 20, fontSize: 14 }}
            onClick={() => setAdding(true)}
          >
            Add app
          </button>
        )}
      </div>
      {adding ? (
        <div className={styles.actions}>
          <Field
            label="App name"
            placeholder="Paytm, CRED, Amazon Pay UPI…"
            value={name}
            maxLength={40}
            error={error}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') add();
            }}
          />
          <div className={styles.actions}>
            <Button variant="secondary" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button className={styles.compactPrimary} onClick={add}>
              Add app
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
