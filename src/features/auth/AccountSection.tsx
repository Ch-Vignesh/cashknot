import { useState } from 'react';
import { Link } from 'react-router';
import { ChevronRightIcon, KeyIcon, LogOutIcon } from '../../ui/icons';
import { Notice } from '../../ui/Notice';
import { useAuth } from './authContext';
import { ChangePasswordForm } from './ChangePasswordForm';
import { useLogOut } from './useLogOut';
import styles from './account.module.css';

/**
 * "Your account" in Accounts and settings: who is logged in, Change password
 * and Log out. On phones this is where Log out lives, behind the settings
 * button on Home, as in the design.
 */
export function AccountSection() {
  const { user, configured } = useAuth();
  const { logOut, pending, error } = useLogOut();
  const [changing, setChanging] = useState(false);
  const email = user?.email ?? '';

  if (!configured) {
    return (
      <section className={styles.group} aria-labelledby="your-account">
        <h2 id="your-account" className={styles.groupTitle}>
          Your account
        </h2>
        <Notice tone="info" title="Login isn’t switched on yet">
          <p>
            Your entries are saved in this browser only. Once login is on, you can move them into
            your account with <Link to="/accounts/backup">Backup and data</Link>.
          </p>
        </Notice>
      </section>
    );
  }

  return (
    <section className={styles.group} aria-labelledby="your-account">
      <h2 id="your-account" className={styles.groupTitle}>
        Your account
      </h2>
      {error ? <Notice tone="error" title={error.message} /> : null}
      <div className={styles.list}>
        <div className={styles.who}>
          <span className={styles.avatar} aria-hidden="true">
            {email.charAt(0).toUpperCase() || '?'}
          </span>
          <div className={styles.whoText}>
            <p className={styles.whoLabel}>Logged in as</p>
            <p className={styles.whoEmail}>{email}</p>
          </div>
        </div>

        <button
          type="button"
          className={styles.rowButton}
          aria-expanded={changing}
          aria-controls="change-password"
          onClick={() => setChanging((open) => !open)}
        >
          <KeyIcon size={20} />
          <span className={styles.rowLabel}>Change password</span>
          <ChevronRightIcon size={18} className={changing ? styles.chevronOpen : styles.chevron} />
        </button>
        {changing ? (
          <div id="change-password" className={styles.expand}>
            <ChangePasswordForm onClose={() => setChanging(false)} />
          </div>
        ) : null}

        <button
          type="button"
          className={styles.rowButton}
          onClick={() => logOut(false)}
          disabled={pending !== null}
        >
          <LogOutIcon size={20} />
          <span className={styles.rowLabel}>{pending === 'here' ? 'Logging out…' : 'Log out'}</span>
        </button>
        <button
          type="button"
          className={styles.rowButton}
          onClick={() => logOut(true)}
          disabled={pending !== null}
        >
          <LogOutIcon size={20} />
          <span className={styles.rowLabel}>
            {pending === 'everywhere' ? 'Logging out everywhere…' : 'Log out on all devices'}
          </span>
        </button>
      </div>
    </section>
  );
}
