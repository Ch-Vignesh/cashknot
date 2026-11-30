import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import {
  checkEmail,
  EMAIL_MESSAGES,
  normalizeEmail,
  RESET_EMAIL_COOLDOWN_SECONDS,
} from '../../domain/auth';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { ChevronLeftIcon } from '../../ui/icons';
import { Notice } from '../../ui/Notice';
import { useAuth } from './authContext';
import type { FriendlyAuthError } from './authErrors';
import type { AuthPageState } from './LoginPage';
import { useCountdown } from './useCountdown';
import styles from './auth.module.css';

/**
 * Sends a reset link. It always says "if an account exists", so nobody can use
 * this page to find out which emails have accounts.
 */
export function ForgotPasswordPage() {
  const { sendPasswordReset } = useAuth();
  const location = useLocation();
  const state = (location.state as AuthPageState | null) ?? {};

  const [email, setEmail] = useState(state.email ?? '');
  const [touched, setTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FriendlyAuthError | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldown, startCooldown] = useCountdown();
  const emailRef = useRef<HTMLInputElement>(null);

  const emailProblem = checkEmail(email);
  const emailError = (touched || submitted) && emailProblem ? EMAIL_MESSAGES[emailProblem] : null;

  async function send() {
    setPending(true);
    setError(null);
    const result = await sendPasswordReset(email);
    setPending(false);
    if (result.ok) {
      setSentTo(normalizeEmail(email));
      startCooldown(RESET_EMAIL_COOLDOWN_SECONDS);
    } else {
      setError(result.error);
      if (result.error.kind === 'email-rate-limited') startCooldown(RESET_EMAIL_COOLDOWN_SECONDS);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || cooldown > 0) return;
    setSubmitted(true);
    if (emailProblem) return emailRef.current?.focus();
    await send();
  }

  const backToLogin = (
    <Link
      to="/login"
      state={{ email: sentTo ?? (emailProblem ? undefined : normalizeEmail(email)) }}
      className={styles.backLink}
    >
      <ChevronLeftIcon size={20} />
      Back to log in
    </Link>
  );

  if (sentTo) {
    return (
      <div className={styles.form}>
        <title>Check your email · CashKnot</title>
        {backToLogin}
        <div className={styles.heading}>
          <h1 className={styles.title}>Check your email</h1>
          <p className={styles.subtitle}>The link in it lets you choose a new password.</p>
        </div>
        <Notice tone="info" title="Reset link sent">
          <p>
            If there's a CashKnot account for <strong className={styles.sentTo}>{sentTo}</strong>,
            an email with a reset link is on its way. The link works for 1 hour.
          </p>
        </Notice>
        {error ? <Notice tone="error" title={error.message} /> : null}
        <p className={styles.subtitle}>No email after a few minutes? Check your spam folder.</p>
        <div className={styles.actions}>
          <Button
            variant="secondary"
            block
            loading={pending}
            loadingLabel="Sending…"
            disabled={cooldown > 0}
            onClick={send}
          >
            {cooldown > 0 ? `Send again in ${cooldown}s` : 'Send again'}
          </Button>
          <Button
            variant="ghost"
            block
            onClick={() => {
              setSentTo(null);
              setSubmitted(false);
              setError(null);
            }}
          >
            Use a different email
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate aria-labelledby="forgot-title">
      <title>Reset your password · CashKnot</title>
      {backToLogin}
      <div className={styles.heading}>
        <h1 id="forgot-title" className={styles.title}>
          Reset your password
        </h1>
        <p className={styles.subtitle}>
          Enter the email you signed up with. We'll send you a link to choose a new password.
        </p>
      </div>

      {error ? <Notice tone="error" title={error.message} /> : null}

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
        onBlur={() => setTouched(email !== '')}
        error={emailError}
        required
      />

      <Button
        type="submit"
        block
        loading={pending}
        loadingLabel="Sending link…"
        disabled={cooldown > 0}
      >
        {cooldown > 0 ? `Try again in ${cooldown}s` : 'Send reset link'}
      </Button>
    </form>
  );
}
