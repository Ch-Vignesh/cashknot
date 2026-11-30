import { useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { Field, type FieldProps } from '../../ui/Field';
import { EyeIcon, EyeOffIcon } from '../../ui/icons';
import styles from './auth.module.css';

interface PasswordFieldProps extends Omit<FieldProps, 'type' | 'trailing'> {
  autoComplete: 'current-password' | 'new-password';
  children?: ReactNode;
  ref?: Ref<HTMLInputElement>;
}

/**
 * Password input with a Show/Hide button and a Caps Lock warning. It never
 * sets maxLength, because that would cut a pasted password short without
 * saying so; the 72-character rule is shown as an error instead.
 */
export function PasswordField({ hint, onKeyDown, onKeyUp, ...props }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  const checkCaps = (event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLock(event.getModifierState?.('CapsLock') ?? false);
  };

  return (
    <Field
      {...props}
      type={visible ? 'text' : 'password'}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      onKeyDown={(event) => {
        checkCaps(event);
        onKeyDown?.(event);
      }}
      onKeyUp={(event) => {
        checkCaps(event);
        onKeyUp?.(event);
      }}
      onBlur={(event) => {
        setCapsLock(false);
        props.onBlur?.(event);
      }}
      hint={capsLock ? <strong className={styles.capsLock}>Caps Lock is on</strong> : hint}
      trailing={
        <button
          type="button"
          className={styles.reveal}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <EyeOffIcon size={22} /> : <EyeIcon size={22} />}
        </button>
      }
    />
  );
}
