import styles from './auth.module.css';

/** Shown for the moment it takes to read a saved session, so the login form doesn't flash. */
export function AuthSplash() {
  return (
    <div className={styles.splash}>
      <span className={styles.splashMark} aria-hidden="true">
        ₹
      </span>
      <p role="status" className="visually-hidden">
        Loading CashKnot…
      </p>
    </div>
  );
}
