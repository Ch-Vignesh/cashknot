import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CloseIcon } from './icons';
import { ToastContext, type ToastApi, type ToastOptions } from './toastContext';
import styles from './Toast.module.css';

interface ActiveToast extends ToastOptions {
  key: number;
}

/** One toast at a time at the bottom of the screen, e.g. "Deleted Swiggy · Undo". */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ActiveToast | null>(null);

  const dismiss = useCallback(() => setToast(null), []);
  const show = useCallback((options: ToastOptions) => {
    setToast({ ...options, key: Date.now() + Math.random() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.durationMs ?? 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const api = useMemo<ToastApi>(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext value={api}>
      {children}
      {/* Always present, so screen readers announce new messages. */}
      <div className={styles.region} role="status" aria-live="polite">
        {toast ? (
          <div key={toast.key} className={styles.toast}>
            <p className={styles.message}>{toast.message}</p>
            {toast.actionLabel ? (
              <button
                type="button"
                className={styles.action}
                onClick={() => {
                  toast.onAction?.();
                  setToast(null);
                }}
              >
                {toast.actionLabel}
              </button>
            ) : null}
            <button type="button" className={styles.close} aria-label="Dismiss" onClick={dismiss}>
              <CloseIcon size={18} />
            </button>
          </div>
        ) : null}
      </div>
    </ToastContext>
  );
}
