import { EyeIcon, EyeOffIcon } from './icons';
import { toggleHideAmounts, useHideAmounts } from './preferences';
import styles from './PrivacyToggle.module.css';

interface PrivacyToggleProps {
  /** "card" sits on the purple card; "page" on the page; "nav" is a sidebar row with its label. */
  tone?: 'card' | 'page' | 'nav';
}

/**
 * Quick "Hide amounts" switch for using CashKnot in public. Every amount in
 * the app turns into ₹•••• until it's pressed again (or H on desktop).
 */
export function PrivacyToggle({ tone = 'page' }: PrivacyToggleProps) {
  const hidden = useHideAmounts();
  const label = hidden ? 'Show amounts' : 'Hide amounts';
  return (
    <button
      type="button"
      className={`${styles.toggle} ${styles[tone]}`}
      aria-pressed={hidden}
      aria-label={tone === 'nav' ? undefined : 'Hide amounts'}
      title={`${label} (H)`}
      onClick={toggleHideAmounts}
    >
      {hidden ? <EyeOffIcon size={22} /> : <EyeIcon size={22} />}
      {tone === 'nav' ? <span>Hide amounts</span> : null}
    </button>
  );
}
