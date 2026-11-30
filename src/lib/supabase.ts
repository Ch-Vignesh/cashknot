import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * The Supabase client: login, sessions and (from the next milestone) the data.
 *
 * Both values are public by design. The publishable (or legacy anon) key only
 * allows what the database's row level security policies allow, which is each
 * user reading and writing their own rows. See docs/SUPABASE_SETUP.md.
 */
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && key);

/** Where the session lives in browser storage. */
export const AUTH_STORAGE_KEY = 'cashknot-auth';

/** '1' keeps the session in localStorage (survives closing the browser); '0' uses sessionStorage. */
export const REMEMBER_KEY = 'cashknot.remember';

function safeStorage(kind: 'local' | 'session'): Storage | null {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    // Storage can be blocked, for example in some private windows.
    return null;
  }
}

export function getRememberMe(): boolean {
  return safeStorage('local')?.getItem(REMEMBER_KEY) !== '0';
}

/**
 * "Keep me logged in on this device". Call before signing in: the session is
 * then written to localStorage (stays after the browser closes) or to
 * sessionStorage (ends when the tab closes).
 */
export function setRememberMe(remember: boolean): void {
  safeStorage('local')?.setItem(REMEMBER_KEY, remember ? '1' : '0');
}

/** Session storage that follows the "Keep me logged in" choice. */
const rememberAwareStorage = {
  getItem(name: string): string | null {
    const active = safeStorage(getRememberMe() ? 'local' : 'session');
    const other = safeStorage(getRememberMe() ? 'session' : 'local');
    return active?.getItem(name) ?? other?.getItem(name) ?? null;
  },
  setItem(name: string, value: string): void {
    const remember = getRememberMe();
    safeStorage(remember ? 'local' : 'session')?.setItem(name, value);
    safeStorage(remember ? 'session' : 'local')?.removeItem(name);
  },
  removeItem(name: string): void {
    safeStorage('local')?.removeItem(name);
    safeStorage('session')?.removeItem(name);
  },
};

/**
 * Auth parameters the page was opened with (query string and hash), read
 * before Supabase removes them from the address bar. A password reset link
 * lands with `#…type=recovery`, or with `error_code=otp_expired` when the
 * link is too old or was already used.
 */
export const initialAuthParams: URLSearchParams = (() => {
  if (typeof window === 'undefined') return new URLSearchParams();
  const params = new URLSearchParams(window.location.search);
  new URLSearchParams(window.location.hash.replace(/^#/, '')).forEach((value, name) =>
    params.set(name, value),
  );
  return params;
})();

export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          storageKey: AUTH_STORAGE_KEY,
          storage: rememberAwareStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          // Implicit flow lets a reset link work even when it's opened in a
          // different browser from the one that asked for it.
          flowType: 'implicit',
        },
      })
    : null;

/** The app's address, for links in emails. Includes the GitHub Pages subpath. */
export function appUrl(path: string): string {
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  return new URL(`${base}${path.replace(/^\//, '')}`, window.location.origin).toString();
}
