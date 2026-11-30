import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import {
  checkEmail,
  EMAIL_MESSAGES,
  LOGIN_COOLDOWN_SECONDS,
  MAX_FAILED_LOGINS,
  normalizeEmail,
} from '../../domain/auth';
import { getRememberMe } from '../../lib/supabase';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { useAuth } from './authContext';
import type { FriendlyAuthError } from './authErrors';
import type { FromState } from './guards';
import { PasswordField } from './PasswordField';
import { useCountdown } from './useCountdown';
import styles from './auth.module.css';

export interface AuthPageState extends FromState {
  /** Pre-fills the email, e.g. when coming from "Log in instead". */
  email?: string;
  /** A message to show on arrival, e.g. "You've logged out." */
  notice?: string;
}

export function LoginPage() {
  const { signIn } = useAuth();
  const location = useLocation();
  const state = (location.state as AuthPageState | null) ?? {};

  const [email, setEmail] = useState(state.email ?? '');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(getRememberMe);
  const [emailTouched, setEmailTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FriendlyAuthError | null>(null);
  const [failures, setFailures] = useState(0);
  const [cooldown, startCooldown] = useCountdown();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const emailProblem = checkEmail(email);
  const emailError =
    (emailTouched || submitted) && emailProblem ? EMAIL_MESSAGES[emailProblem] : null;
  const passwordError = submitted && password === '' ? 'Enter your password.' : null;
  const handoff = { email: emailProblem ? undefined : normalizeEmail(email), from: state.from };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || cooldown > 0) return;
    setSubmitted(true);
    setError(null);
    if (emailProblem) return emailRef.current?.focus();
    if (password === '') return passwordRef.current?.focus();

    setPending(true);
    const result = await signIn(email, password, remember);
    setPending(false);
    // On success the route guard opens the app (or the page that sent us here).
    if (result.ok) return;

    setError(result.error);
    if (result.error.kind === 'invalid-credentials') {
      const count = failures + 1;
      if (count >= MAX_FAILED_LOGINS) {
        startCooldown(LOGIN_COOLDOWN_SECONDS);
        setFailures(0);
      } else {
        setFailures(count);
      }
      setPassword('');
      setSubmitted(false);
      passwordRef.current?.focus();
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate aria-labelledby="login-title">
      <title>Log in · CashKnot</title>
      <div className={styles.heading}>
        <h1 id="login-title" className={styles.title}>
          Welcome back
        </h1>
        <p className={styles.subtitle}>Log in to see where your money went this month.</p>
      </div>

      {cooldown > 0 ? (
        <Notice tone="error" title={`Too many wrong passwords. Try again in ${cooldown}s.`}>
          <p>
            Forgot it?{' '}
            <Link to="/forgot-password" state={handoff}>
              Reset your password
            </Link>
            .
          </p>
        </Notice>
      ) : error ? (
        <Notice tone="error" title={error.message}>
          {error.kind === 'invalid-credentials' ? (
            <p>
              Check for typos, or{' '}
              <Link to="/forgot-password" state={handoff}>
                reset your password
              </Link>
              .
            </p>
          ) : null}
        </Notice>
      ) : state.notice && !submitted ? (
        <Notice tone="success" title={state.notice} />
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
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={passwordError}
          required
        />
        <div className={styles.row}>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            Keep me logged in
          </label>
          <Link to="/forgot-password" state={handoff} className={styles.inlineLink}>
            Forgot password?
          </Link>
        </div>
      </div>

      <Button
        type="submit"
        block
        loading={pending}
        loadingLabel="Logging in…"
        disabled={cooldown > 0}
      >
        {cooldown > 0 ? `Try again in ${cooldown}s` : 'Log in'}
      </Button>

      <p className={styles.switch}>
        New to CashKnot?{' '}
        <Link to="/signup" state={handoff}>
          Create an account
        </Link>
      </p>
    </form>
  );
}
