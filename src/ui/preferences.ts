import { useSyncExternalStore } from 'react';

/**
 * Per-device preferences that aren't part of the user's data: the color
 * theme and "Hide amounts". Kept in localStorage so they apply before the
 * data loads, and so hiding amounts on a shared screen sticks after reload.
 */

export type ThemeChoice = 'system' | 'light' | 'dark';

interface Preferences {
  theme: ThemeChoice;
  hideAmounts: boolean;
}

const THEME_KEY = 'cashknot.theme';
const HIDE_KEY = 'cashknot.hideAmounts';

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the choice lasts until the tab closes.
  }
}

function load(): Preferences {
  const theme = read(THEME_KEY);
  return {
    theme: theme === 'light' || theme === 'dark' ? theme : 'system',
    hideAmounts: read(HIDE_KEY) === '1',
  };
}

let current: Preferences =
  typeof window === 'undefined' ? { theme: 'system', hideAmounts: false } : load();
const listeners = new Set<() => void>();

function update(patch: Partial<Preferences>) {
  current = { ...current, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Puts the theme on <html> (index.html does the same before first paint). */
export function applyTheme(theme: ThemeChoice) {
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
}

export function setTheme(theme: ThemeChoice) {
  write(THEME_KEY, theme === 'system' ? null : theme);
  applyTheme(theme);
  update({ theme });
}

export function setHideAmounts(hideAmounts: boolean) {
  write(HIDE_KEY, hideAmounts ? '1' : null);
  update({ hideAmounts });
}

export function toggleHideAmounts() {
  setHideAmounts(!current.hideAmounts);
}

export function useTheme(): ThemeChoice {
  return useSyncExternalStore(
    subscribe,
    () => current.theme,
    () => 'system',
  );
}

export function useHideAmounts(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => current.hideAmounts,
    () => false,
  );
}

/** Tests start each case from defaults. */
export function resetPreferencesForTests() {
  current = { theme: 'system', hideAmounts: false };
  listeners.forEach((listener) => listener());
}
