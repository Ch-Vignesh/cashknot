import type { ReactNode, Ref } from 'react';
import { AlertIcon, CheckIcon, MailIcon } from './icons';
import styles from './Notice.module.css';

type Tone = 'error' | 'success' | 'info';

interface NoticeProps {
  tone: Tone;
  title?: string;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

const ICONS: Record<Tone, ReactNode> = {
  error: <AlertIcon size={20} />,
  success: <CheckIcon size={20} />,
  info: <MailIcon size={20} />,
};

/**
 * A short message in a soft colored box. Errors are announced straight away;
 * the others politely. Always has an icon, so color isn't the only signal.
 */
export function Notice({ tone, title, children, ref }: NoticeProps) {
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role={tone === 'error' ? 'alert' : 'status'}
      className={`${styles.notice} ${styles[tone]}`}
    >
      <span className={styles.icon}>{ICONS[tone]}</span>
      <div className={styles.body}>
        {title ? <p className={styles.title}>{title}</p> : null}
        {children}
      </div>
    </div>
  );
}
