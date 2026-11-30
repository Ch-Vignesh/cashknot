import { useSyncExternalStore } from 'react';
import { useData } from '../../data/dataContext';
import type { SyncStatus } from '../../data/offlineBackend';
import styles from './SyncBadge.module.css';

const IDLE: SyncStatus = { pending: 0, offline: false, syncing: false };
const noSubscribe = () => () => {};
const idle = () => IDLE;

/**
 * Shows only while something is off: offline, or changes made offline still
 * waiting to reach the server. Everything else is silent.
 */
export function SyncBadge() {
  const { store } = useData();
  const sync = store.syncing;
  const status = useSyncExternalStore(
    sync ? sync.subscribeSync : noSubscribe,
    sync ? sync.syncStatus : idle,
  );
  if (!sync || (!status.offline && status.pending === 0)) return null;

  const waiting = `${status.pending} ${status.pending === 1 ? 'change' : 'changes'}`;
  const text = status.offline
    ? status.pending > 0
      ? `Offline · ${waiting} saved on this device, waiting to sync`
      : 'Offline · showing what this device saved last'
    : `Syncing ${waiting}…`;

  return (
    <div role="status" className={styles.badge}>
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {status.offline ? (
          <>
            <path d="M3 3l18 18" />
            <path d="M8.5 8.5A5 5 0 0 0 7 18h10" />
            <path d="M12 6a6 6 0 0 1 5.6 3.9A4 4 0 0 1 20.5 16" />
          </>
        ) : (
          <path d="M21 12a9 9 0 1 1-3-6.7M21 4v5h-5" />
        )}
      </svg>
      <span className={styles.text}>{text}</span>
      {status.offline && status.pending > 0 ? (
        <button type="button" className={styles.retry} onClick={() => void sync.sync()}>
          Try now
        </button>
      ) : null}
    </div>
  );
}
