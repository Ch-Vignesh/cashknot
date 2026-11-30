import { useSyncExternalStore } from 'react';

/**
 * "Install CashKnot" (spec, Data safety): Chrome, Edge and Android fire
 * beforeinstallprompt when the app can be installed. We keep the event and
 * show our own suggestion after a few entries. Safari has no such event;
 * there, people use Share → Add to Home Screen.
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISSED_KEY = 'cashknot.installDismissed';

let deferred: InstallPromptEvent | null = null;
let dismissed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

if (typeof window !== 'undefined') {
  try {
    dismissed = window.localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    // Storage blocked: ask again next time.
  }
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** True when the browser can install the app and the person hasn't said "Not now". */
export function useCanInstall(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => deferred !== null && !dismissed,
    () => false,
  );
}

export async function install(): Promise<void> {
  if (!deferred) return;
  const event = deferred;
  deferred = null;
  notify();
  await event.prompt();
}

export function dismissInstall() {
  dismissed = true;
  try {
    window.localStorage.setItem(DISMISSED_KEY, '1');
  } catch {
    // Fine: it just shows again next visit.
  }
  notify();
}
