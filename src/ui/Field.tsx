import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { AlertIcon } from './icons';
import styles from './Field.module.css';

export interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  /** Shown in place of the hint, in red with an icon. */
  error?: string | null;
  hint?: ReactNode;
  /** Something at the end of the label row, such as "Forgot password?". */
  labelAction?: ReactNode;
  /** A button inside the input's right edge, such as Show password. */
  trailing?: ReactNode;
  /** Extra content under the input, such as the password rules. */
  children?: ReactNode;
  id?: string;
  ref?: Ref<HTMLInputElement>;
}

/** A labelled text input in the design's style: 52px tall, 16px corners, 1.5px border. */
export function Field({
  label,
  error,
  hint,
  labelAction,
  trailing,
  children,
  id,
  ref,
  className,
  ...inputProps
}: FieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const messageId = `${inputId}-message`;
  const hasMessage = Boolean(error || hint);

  return (
    <div className={styles.field}>
      <div className={styles.labelRow}>
        <label htmlFor={inputId} className={styles.label}>
          {label}
        </label>
        {labelAction}
      </div>
      <div className={`${styles.control} ${trailing ? styles.hasTrailing : ''}`}>
        <input
          ref={ref}
          id={inputId}
          className={`${styles.input} ${className ?? ''}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={hasMessage ? messageId : undefined}
          {...inputProps}
        />
        {trailing ? <div className={styles.trailing}>{trailing}</div> : null}
      </div>
      {error ? (
        <p id={messageId} className={styles.error}>
          <AlertIcon size={16} />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p id={messageId} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      {children}
    </div>
  );
}
