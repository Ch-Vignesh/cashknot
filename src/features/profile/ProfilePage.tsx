import { format, parseISO } from 'date-fns';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useData, useSnapshot } from '../../data/dataContext';
import { checkName, cleanName, NAME_MAX_LENGTH, NAME_MESSAGES } from '../../domain/profile';
import type { WeekStartsOn } from '../../domain/types';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { ChevronRightIcon, KeyIcon, LogOutIcon, UserIcon } from '../../ui/icons';
import { Notice } from '../../ui/Notice';
import {
  setHideAmounts,
  setTheme,
  useHideAmounts,
  useTheme,
  type ThemeChoice,
} from '../../ui/preferences';
import { useToast } from '../../ui/toastContext';
import { SettingsHeader } from '../accounts/parts';
import settings from '../accounts/settings.module.css';
import { useAuth } from '../auth/authContext';
import type { FriendlyAuthError } from '../auth/authErrors';
import { ChangePasswordForm } from '../auth/ChangePasswordForm';
import account from '../auth/account.module.css';
import { useLogOut } from '../auth/useLogOut';
import styles from './ProfilePage.module.css';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function formatDay(iso: string | null): string | null {
  return iso ? format(parseISO(iso), 'd MMM yyyy') : null;
}

function formatMoment(iso: string | null): string | null {
  return iso ? format(parseISO(iso), 'd MMM yyyy, h:mm aaa') : null;
}

/**
 * Profile and settings: who is logged in, their name and account info,
 * per-device preferences, and log out. Reached from the avatar on Home
 * (phones) and at the bottom of the sidebar (tablet and desktop).
 */
export function ProfilePage() {
  const { user, configured } = useAuth();
  const [open, setOpen] = useState<'name' | 'password' | null>(null);
  const toggle = (panel: 'name' | 'password') =>
    setOpen((current) => (current === panel ? null : panel));

  return (
    <div className={`${settings.page} ${settings.pageWide}`}>
      <SettingsHeader title="Profile and settings" />

      <section className={styles.card} aria-label="Your profile">
        <Avatar name={user?.name} email={user?.email} size="lg" />
        <div className={styles.cardText}>
          <p className={styles.cardName}>
            {configured ? (user?.name ?? 'Add your name') : 'CashKnot on this browser'}
          </p>
          <p className={styles.cardEmail}>{configured ? user?.email : 'Saved in this browser'}</p>
        </div>
      </section>

      <div className={settings.columns}>
        <div className={settings.column}>
          {configured ? (
            <section className={settings.group} aria-labelledby="profile-account">
              <h2 id="profile-account" className={settings.groupTitle}>
                Account
              </h2>
              <div className={account.list}>
                <button
                  type="button"
                  className={`${account.rowButton} ${styles.firstRow}`}
                  aria-expanded={open === 'name'}
                  aria-controls="edit-name"
                  onClick={() => toggle('name')}
                >
                  <UserIcon size={20} />
                  <span className={account.rowLabel}>Name</span>
                  <span className={styles.rowValue}>{user?.name ?? 'Not set'}</span>
                  <ChevronRightIcon
                    size={18}
                    className={open === 'name' ? account.chevronOpen : account.chevron}
                  />
                </button>
                {open === 'name' ? (
                  <div id="edit-name" className={account.expand}>
                    <NameForm initial={user?.name ?? ''} onClose={() => setOpen(null)} />
                  </div>
                ) : null}

                <button
                  type="button"
                  className={account.rowButton}
                  aria-expanded={open === 'password'}
                  aria-controls="change-password"
                  onClick={() => toggle('password')}
                >
                  <KeyIcon size={20} />
                  <span className={account.rowLabel}>Change password</span>
                  <ChevronRightIcon
                    size={18}
                    className={open === 'password' ? account.chevronOpen : account.chevron}
                  />
                </button>
                {open === 'password' ? (
                  <div id="change-password" className={account.expand}>
                    <ChangePasswordForm onClose={() => setOpen(null)} />
                  </div>
                ) : null}
              </div>
            </section>
          ) : (
            <section className={settings.group} aria-labelledby="profile-account">
              <h2 id="profile-account" className={settings.groupTitle}>
                Account
              </h2>
              <Notice tone="info" title="Login isn’t switched on yet">
                <p>
                  Your entries are saved in this browser only. Once login is on, you can move them
                  into your account with <Link to="/accounts/backup">Backup and data</Link>.
                </p>
              </Notice>
            </section>
          )}

          <AccountInfo />
        </div>

        <div className={settings.column}>
          <Preferences />
          <section className={settings.group} aria-labelledby="profile-widget">
            <h2 id="profile-widget" className={settings.groupTitle}>
              iPhone
            </h2>
            <ul className={settings.list}>
              <li>
                <Link to="/profile/widget" className={settings.settingRow}>
                  <span className={settings.settingLabel}>Home Screen and lock screen widget</span>
                  <span className={settings.settingValue}>Set up</span>
                  <ChevronRightIcon size={18} className={settings.chevron} />
                </Link>
              </li>
            </ul>
          </section>
          {configured ? <LogOutGroup /> : null}
        </div>
      </div>
    </div>
  );
}

/** Saves the display name with the login. Empty removes it. */
function NameForm({ initial, onClose }: { initial: string; onClose: () => void }) {
  const { updateName } = useAuth();
  const toast = useToast();
  const [value, setValue] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FriendlyAuthError | null>(null);
  const problem = checkName(value);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || problem) return;
    setPending(true);
    setError(null);
    const result = await updateName(value);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.show({ message: cleanName(value) ? 'Name saved.' : 'Name removed.' });
    onClose();
  }

  return (
    <form className={account.passwordForm} onSubmit={handleSubmit} noValidate aria-label="Name">
      {error ? <Notice tone="error" title={error.message} /> : null}
      <Field
        label="Your name"
        autoComplete="name"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        error={problem ? NAME_MESSAGES[problem] : null}
        hint={`Shown on Home as a greeting. Up to ${NAME_MAX_LENGTH} characters; leave empty to remove it.`}
        autoFocus
      />
      <div className={account.formActions}>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={pending} loadingLabel="Saving…" className={account.save}>
          Save name
        </Button>
      </div>
    </form>
  );
}

/** Member since, last login and how much is stored. */
function AccountInfo() {
  const { user, configured } = useAuth();
  const { entries, accounts, tags } = useSnapshot();
  const stored = [
    plural(entries.filter((e) => e.deletedAt === null).length, 'entry', 'entries'),
    plural(accounts.filter((a) => !a.archived).length, 'account', 'accounts'),
    plural(tags.filter((t) => !t.archived).length, 'tag', 'tags'),
  ].join(' · ');
  const memberSince = configured ? formatDay(user?.createdAt ?? null) : null;
  const lastLogin = configured ? formatMoment(user?.lastSignInAt ?? null) : null;

  return (
    <section className={settings.group} aria-labelledby="profile-info">
      <h2 id="profile-info" className={settings.groupTitle}>
        Account info
      </h2>
      <dl className={`${settings.list} ${styles.info}`}>
        {memberSince ? (
          <div className={styles.infoRow}>
            <dt>Member since</dt>
            <dd>{memberSince}</dd>
          </div>
        ) : null}
        {lastLogin ? (
          <div className={styles.infoRow}>
            <dt>Last login</dt>
            <dd>{lastLogin}</dd>
          </div>
        ) : null}
        <div className={styles.infoRow}>
          <dt>{configured ? 'Stored in your account' : 'Stored in this browser'}</dt>
          <dd>{stored}</dd>
        </div>
      </dl>
    </section>
  );
}

/** Per-device choices (theme, hide amounts) and the account-wide ones. */
function Preferences() {
  const theme = useTheme();
  const hideAmounts = useHideAmounts();
  const { store } = useData();
  const { settings: data } = useSnapshot();

  return (
    <section className={settings.group} aria-labelledby="profile-preferences">
      <h2 id="profile-preferences" className={settings.groupTitle}>
        Preferences
      </h2>
      <ul className={settings.list}>
        <li>
          <label className={settings.settingRow}>
            <span className={settings.settingLabel}>Appearance</span>
            <select
              className={settings.inlineSelect}
              value={theme}
              onChange={(e) => setTheme(e.target.value as ThemeChoice)}
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
        </li>
        <li>
          <label className={settings.settingRow}>
            <span className={settings.settingLabel}>Hide amounts on this device</span>
            <input
              type="checkbox"
              className={settings.toggle}
              checked={hideAmounts}
              onChange={(e) => setHideAmounts(e.target.checked)}
            />
          </label>
        </li>
        <li>
          <label className={settings.settingRow}>
            <span className={settings.settingLabel}>Weeks start on</span>
            <select
              className={settings.inlineSelect}
              value={data.weekStartsOn}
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
          <label className={settings.settingRow}>
            <span className={settings.settingLabel}>
              Keyboard shortcuts: N for a new entry, H to hide amounts
            </span>
            <input
              type="checkbox"
              className={settings.toggle}
              checked={data.shortcutsEnabled}
              onChange={(e) => void store.updateSettings({ shortcutsEnabled: e.target.checked })}
            />
          </label>
        </li>
      </ul>
    </section>
  );
}

function LogOutGroup() {
  const { logOut, pending, error } = useLogOut();
  const { store } = useData();
  const confirmAndLogOut = (everywhere: boolean) => {
    const waiting = store.syncing?.syncStatus().pending ?? 0;
    if (
      waiting > 0 &&
      !window.confirm(
        `${waiting} ${waiting === 1 ? 'change' : 'changes'} made offline haven’t synced yet and will be lost if you log out. Log out anyway?`,
      )
    ) {
      return;
    }
    void logOut(everywhere);
  };
  return (
    <section className={settings.group} aria-labelledby="profile-log-out">
      <h2 id="profile-log-out" className={settings.groupTitle}>
        Log out
      </h2>
      {error ? <Notice tone="error" title={error.message} /> : null}
      <div className={account.list}>
        <button
          type="button"
          className={`${account.rowButton} ${styles.firstRow}`}
          onClick={() => confirmAndLogOut(false)}
          disabled={pending !== null}
        >
          <LogOutIcon size={20} />
          <span className={account.rowLabel}>
            {pending === 'here' ? 'Logging out…' : 'Log out'}
          </span>
        </button>
        <button
          type="button"
          className={account.rowButton}
          onClick={() => confirmAndLogOut(true)}
          disabled={pending !== null}
        >
          <LogOutIcon size={20} />
          <span className={account.rowLabel}>
            {pending === 'everywhere' ? 'Logging out everywhere…' : 'Log out on all devices'}
          </span>
        </button>
      </div>
    </section>
  );
}
