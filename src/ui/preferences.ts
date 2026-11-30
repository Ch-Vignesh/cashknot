import { useSyncExternalStore } from 'react';

/**
 * Per-device preferences that aren't part of the user's data: the color
 * theme and "Hide amounts". Kept in localStorage so they apply before the
 * data loads, and so hiding amounts on a shared screen sticks after reload.
 *
 * The app is light unless Dark is picked; the device's dark setting is
 * ignored on purpose.
 */

export type ThemeChoice = 'light' | 'dark';

/** Browser toolbar color on phones, per theme. */
const THEME_COLORS: Record<ThemeChoice, string> = { light: '#3D2BE8', dark: '#121214' };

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
  return {
    theme: read(THEME_KEY) === 'dark' ? 'dark' : 'light',
    hideAmounts: read(HIDE_KEY) === '1',
  };
}

let current: Preferences =
  typeof window === 'undefined' ? { theme: 'light', hideAmounts: false } : load();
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
  if (theme === 'dark') root.dataset.theme = 'dark';
  else delete root.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme);
}

export function setTheme(theme: ThemeChoice) {
  write(THEME_KEY, theme === 'dark' ? 'dark' : null);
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
    () => 'light',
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
  current = { theme: 'light', hideAmounts: false };
  listeners.forEach((listener) => listener());
}
