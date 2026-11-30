import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { CheckIcon, CloseIcon } from './icons';
import styles from './FlashNotice.module.css';

const SHOW_FOR_MS = 6000;

/**
 * Shows `location.state.notice` (e.g. "Password updated") as a short toast,
 * then clears it from history so a reload doesn't show it again.
 */
export function FlashNotice() {
  const location = useLocation();
  const navigate = useNavigate();
  const notice = (location.state as { notice?: string } | null)?.notice;

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => {
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    }, SHOW_FOR_MS);
    return () => window.clearTimeout(timer);
  }, [notice, navigate, location.pathname, location.search]);

  if (!notice) return null;

  return (
    <div className={styles.flash} role="status">
      <CheckIcon size={18} className={styles.icon} />
      <p className={styles.text}>{notice}</p>
      <button
        type="button"
        className={styles.close}
        aria-label="Dismiss"
        onClick={() =>
          navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
        }
      >
        <CloseIcon size={18} />
      </button>
    </div>
  );
}
