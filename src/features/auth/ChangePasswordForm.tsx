import { useRef, useState, type FormEvent } from 'react';
import { checkPassword } from '../../domain/auth';
import { Button } from '../../ui/Button';
import { Notice } from '../../ui/Notice';
import { useAuth } from './authContext';
import type { FriendlyAuthError } from './authErrors';
import { PasswordField } from './PasswordField';
import { PasswordRules } from './PasswordRules';
import styles from './account.module.css';

interface ChangePasswordFormProps {
  onClose: () => void;
}

/** Change password while logged in. Asks for the current password first. */
export function ChangePasswordForm({ onClose }: ChangePasswordFormProps) {
  const { user, changePassword } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FriendlyAuthError | null>(null);
  const [done, setDone] = useState(false);
  const currentRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  const nextOk = checkPassword(next).valid;
  const currentError = submitted && current === '' ? 'Enter your current password.' : null;
  const nextError =
    submitted && !nextOk
      ? next === ''
        ? 'Choose a new password.'
        : "Your password doesn't meet all the rules yet."
      : submitted && next !== '' && next === current
        ? 'Choose a password different from your current one.'
        : null;
  const confirmError =
    submitted && confirm === ''
      ? 'Type your new password again.'
      : submitted && confirm !== next
        ? "Passwords don't match."
        : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setSubmitted(true);
    setError(null);
    setDone(false);
    if (current === '') return currentRef.current?.focus();
    if (!nextOk || next === current) return nextRef.current?.focus();
    if (confirm !== next) return confirmRef.current?.focus();

    setPending(true);
    const result = await changePassword(current, next);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      if (result.error.kind === 'invalid-credentials') {
        setCurrent('');
        currentRef.current?.focus();
      }
      return;
    }
    setDone(true);
    setSubmitted(false);
    setCurrent('');
    setNext('');
    setConfirm('');
  }

  return (
    <form
      className={styles.passwordForm}
      onSubmit={handleSubmit}
      noValidate
      aria-label="Change password"
    >
      {/* Lets password managers update the right saved login. */}
      <input
        type="email"
        autoComplete="username"
        value={user?.email ?? ''}
        readOnly
        tabIndex={-1}
        aria-hidden="true"
        className="visually-hidden"
      />
      {done ? <Notice tone="success" title="Password changed." /> : null}
      {error ? <Notice tone="error" title={error.message} /> : null}
      <PasswordField
        ref={currentRef}
        label="Current password"
        autoComplete="current-password"
        value={current}
        onChange={(event) => setCurrent(event.target.value)}
        error={currentError}
        required
      />
      <PasswordField
        ref={nextRef}
        label="New password"
        autoComplete="new-password"
        value={next}
        onChange={(event) => setNext(event.target.value)}
        error={nextError}
        required
      >
        <PasswordRules password={next} />
      </PasswordField>
      <PasswordField
        ref={confirmRef}
        label="Confirm new password"
        autoComplete="new-password"
        value={confirm}
        onChange={(event) => setConfirm(event.target.value)}
        error={confirmError}
        required
      />
      <div className={styles.formActions}>
        <Button variant="secondary" onClick={onClose}>
          {done ? 'Close' : 'Cancel'}
        </Button>
        <Button type="submit" loading={pending} loadingLabel="Saving…" className={styles.save}>
          Save password
        </Button>
      </div>
    </form>
  );
}
