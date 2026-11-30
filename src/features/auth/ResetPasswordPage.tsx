import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { checkPassword } from '../../domain/auth';
import { initialAuthParams } from '../../lib/supabase';
import { Button } from '../../ui/Button';
import { Notice } from '../../ui/Notice';
import { useAuth } from './authContext';
import { authErrorOf, type FriendlyAuthError } from './authErrors';
import { AuthSplash } from './AuthSplash';
import { PasswordField } from './PasswordField';
import { PasswordRules } from './PasswordRules';
import styles from './auth.module.css';

/** An expired or reused link arrives with error_code in the URL. */
const linkFailed = initialAuthParams.has('error_code') || initialAuthParams.has('error');

/**
 * Where the reset email's link lands. Supabase signs the user in from the
 * link; this page then asks for the new password.
 */
export function ResetPasswordPage() {
  const { status, recovering, completePasswordReset } = useAuth();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [confirmTouched, setConfirmTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FriendlyAuthError | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  if (status === 'loading') return <AuthSplash />;

  if (linkFailed || status === 'signed-out' || error?.kind === 'session-ended') {
    return (
      <div className={styles.form}>
        <title>Link expired · CashKnot</title>
        <div className={styles.heading}>
          <h1 className={styles.title}>This link has expired</h1>
          <p className={styles.subtitle}>
            Reset links work once, for 1 hour. Ask for a new one and use the latest email.
          </p>
        </div>
        <Notice tone="error" title={authErrorOf('link-expired').message} />
        <div className={styles.actions}>
          <Link to="/forgot-password" className={styles.primaryLink}>
            Send a new link
          </Link>
          <p className={styles.switch}>
            <Link to="/login">Back to log in</Link>
          </p>
        </div>
      </div>
    );
  }

  if (!recovering) {
    // Logged in normally: changing the password needs the current one.
    return (
      <div className={styles.form}>
        <title>Change password · CashKnot</title>
        <div className={styles.heading}>
          <h1 className={styles.title}>You're already logged in</h1>
          <p className={styles.subtitle}>
            To choose a new password, use Change password in Accounts and settings.
          </p>
        </div>
        <Link to="/accounts" className={styles.primaryLink}>
          Go to Accounts and settings
        </Link>
      </div>
    );
  }

  const passwordOk = checkPassword(password).valid;
  const passwordError =
    submitted && !passwordOk
      ? password === ''
        ? 'Choose a new password.'
        : "Your password doesn't meet all the rules yet."
      : null;
  const confirmError =
    submitted && confirm === ''
      ? 'Type your new password again.'
      : (confirmTouched || submitted) && confirm !== '' && confirm !== password
        ? "Passwords don't match."
        : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setSubmitted(true);
    setError(null);
    if (!passwordOk) return passwordRef.current?.focus();
    if (confirm !== password) return confirmRef.current?.focus();

    setPending(true);
    const result = await completePasswordReset(password);
    setPending(false);
    if (result.ok) {
      navigate('/', { replace: true, state: { notice: "Password updated. You're logged in." } });
    } else {
      setError(result.error);
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate aria-labelledby="reset-title">
      <title>Choose a new password · CashKnot</title>
      <div className={styles.heading}>
        <h1 id="reset-title" className={styles.title}>
          Choose a new password
        </h1>
        <p className={styles.subtitle}>You'll use it the next time you log in on any device.</p>
      </div>

      {error ? <Notice tone="error" title={error.message} /> : null}

      <div className={styles.fields}>
        <PasswordField
          ref={passwordRef}
          label="New password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={passwordError}
          required
        >
          <PasswordRules password={password} />
        </PasswordField>
        <PasswordField
          ref={confirmRef}
          label="Confirm new password"
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          onBlur={() => setConfirmTouched(confirm !== '')}
          error={confirmError}
          required
        />
      </div>

      <Button type="submit" block loading={pending} loadingLabel="Saving…">
        Save new password
      </Button>
    </form>
  );
}
