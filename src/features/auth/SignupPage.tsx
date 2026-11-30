import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { checkEmail, checkPassword, EMAIL_MESSAGES, normalizeEmail } from '../../domain/auth';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { useAuth } from './authContext';
import type { FriendlyAuthError } from './authErrors';
import type { AuthPageState } from './LoginPage';
import { PasswordField } from './PasswordField';
import { PasswordRules } from './PasswordRules';
import styles from './auth.module.css';

export function SignupPage() {
  const { signUp } = useAuth();
  const location = useLocation();
  const state = (location.state as AuthPageState | null) ?? {};

  const [email, setEmail] = useState(state.email ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [confirmTouched, setConfirmTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FriendlyAuthError | null>(null);
  /** The address Supabase said is taken, so the field stays marked until it changes. */
  const [takenEmail, setTakenEmail] = useState<string | null>(null);
  const [confirmationSentTo, setConfirmationSentTo] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  const normalized = normalizeEmail(email);
  const emailProblem = checkEmail(email);
  const passwordOk = checkPassword(password).valid;

  const emailError =
    (emailTouched || submitted) && emailProblem
      ? EMAIL_MESSAGES[emailProblem]
      : takenEmail !== null && normalized === takenEmail
        ? 'This email already has an account.'
        : null;
  const passwordError =
    submitted && !passwordOk
      ? password === ''
        ? 'Choose a password.'
        : "Your password doesn't meet all the rules yet."
      : null;
  const confirmError =
    submitted && confirm === ''
      ? 'Type your password again.'
      : (confirmTouched || submitted) && confirm !== '' && confirm !== password
        ? "Passwords don't match."
        : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setSubmitted(true);
    setError(null);
    if (emailProblem) return emailRef.current?.focus();
    if (!passwordOk) return passwordRef.current?.focus();
    if (confirm !== password) return confirmRef.current?.focus();

    setPending(true);
    const result = await signUp(email, password);
    setPending(false);

    if (!result.ok) {
      setError(result.error);
      if (result.error.kind === 'email-exists') {
        setTakenEmail(normalized);
        emailRef.current?.focus();
      }
      return;
    }
    // With email confirmation off, the route guard now opens the app.
    if (result.needsConfirmation) setConfirmationSentTo(normalized);
  }

  if (confirmationSentTo) {
    return (
      <div className={styles.form}>
        <title>Confirm your email · CashKnot</title>
        <div className={styles.heading}>
          <h1 className={styles.title}>Confirm your email</h1>
          <p className={styles.subtitle}>One more step before you can log in.</p>
        </div>
        <Notice tone="info" title="Check your inbox">
          <p>
            We sent a link to <strong className={styles.sentTo}>{confirmationSentTo}</strong>. Open
            it to finish creating your account.
          </p>
        </Notice>
        <p className={styles.switch}>
          <Link to="/login" state={{ email: confirmationSentTo }}>
            Back to log in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate aria-labelledby="signup-title">
      <title>Create an account · CashKnot</title>
      <div className={styles.heading}>
        <h1 id="signup-title" className={styles.title}>
          Create your account
        </h1>
        <p className={styles.subtitle}>Free, and your entries are only ever visible to you.</p>
      </div>

      {error ? (
        <Notice tone="error" title={error.message}>
          {error.kind === 'email-exists' ? (
            <p>
              <Link to="/login" state={{ email: normalized, from: state.from }}>
                Log in instead
              </Link>{' '}
              or{' '}
              <Link to="/forgot-password" state={{ email: normalized }}>
                reset your password
              </Link>
              .
            </p>
          ) : null}
        </Notice>
      ) : null}

      <div className={styles.fields}>
        <Field
          ref={emailRef}
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          onBlur={() => setEmailTouched(email !== '')}
          error={emailError}
          required
        />
        <PasswordField
          ref={passwordRef}
          label="Password"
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
          label="Confirm password"
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          onBlur={() => setConfirmTouched(confirm !== '')}
          error={confirmError}
          required
        />
      </div>

      <Button type="submit" block loading={pending} loadingLabel="Creating account…">
        Create account
      </Button>

      <p className={styles.switch}>
        Already have an account?{' '}
        <Link
          to="/login"
          state={{ email: emailProblem ? undefined : normalized, from: state.from }}
        >
          Log in
        </Link>
      </p>
    </form>
  );
}
