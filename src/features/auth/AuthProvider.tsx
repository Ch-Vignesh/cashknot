import type { User } from '@supabase/supabase-js';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { normalizeEmail } from '../../domain/auth';
import { cleanName } from '../../domain/profile';
import {
  appUrl,
  initialAuthParams,
  isSupabaseConfigured,
  setRememberMe,
  supabase,
} from '../../lib/supabase';
import { AuthContext, type AuthContextValue, type AuthResult, type AuthUser } from './authContext';
import { authErrorOf, friendlyAuthError, type FriendlyAuthError } from './authErrors';

const RECOVERING_KEY = 'cashknot.recovering';

const OK: AuthResult = { ok: true };
const fail = (error: FriendlyAuthError): AuthResult => ({ ok: false, error });
const notConfigured = () => fail(authErrorOf('not-configured'));

function readRecovering(): boolean {
  if (initialAuthParams.get('type') === 'recovery') return true;
  try {
    return window.sessionStorage.getItem(RECOVERING_KEY) === '1';
  } catch {
    return false;
  }
}

function writeRecovering(value: boolean): void {
  try {
    if (value) window.sessionStorage.setItem(RECOVERING_KEY, '1');
    else window.sessionStorage.removeItem(RECOVERING_KEY);
  } catch {
    // Storage blocked: the flag then lasts only for this page load.
  }
}

function toAuthUser(user: User | undefined | null): AuthUser | null {
  if (!user) return null;
  const rawName: unknown = user.user_metadata?.name;
  const name = typeof rawName === 'string' ? cleanName(rawName) : '';
  return {
    id: user.id,
    email: user.email ?? '',
    name: name || null,
    createdAt: user.created_at ?? null,
    lastSignInAt: user.last_sign_in_at ?? null,
  };
}

interface SessionState {
  status: AuthContextValue['status'];
  user: AuthUser | null;
}

/**
 * Holds who is logged in and offers the login actions. Supabase keeps the
 * session in browser storage and refreshes it on its own, so a returning user
 * stays logged in until they log out (or chose not to be remembered).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({
    status: supabase ? 'loading' : 'signed-out',
    user: null,
  });
  const [recovering, setRecovering] = useState(readRecovering);

  useEffect(() => {
    if (!supabase) return;
    // Fires once straight away (INITIAL_SESSION), then on every change,
    // including log-outs in other tabs.
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') {
        writeRecovering(true);
        setRecovering(true);
      }
      if (event === 'SIGNED_OUT') {
        writeRecovering(false);
        setRecovering(false);
      }
      const user = toAuthUser(next?.user);
      setSession((current) => {
        const status = user ? 'signed-in' : 'signed-out';
        // Token refreshes arrive every hour; skip re-rendering when nothing changed.
        if (
          current.status === status &&
          current.user?.id === user?.id &&
          current.user?.email === user?.email &&
          current.user?.name === user?.name &&
          current.user?.lastSignInAt === user?.lastSignInAt
        ) {
          return current;
        }
        return { status, user };
      });
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const client = supabase;
    return {
      ...session,
      configured: isSupabaseConfigured,
      recovering,

      async signIn(email, password, remember) {
        if (!client) return notConfigured();
        setRememberMe(remember);
        const { error } = await client.auth.signInWithPassword({
          email: normalizeEmail(email),
          password,
        });
        return error ? fail(friendlyAuthError(error)) : OK;
      },

      async signUp(email, password) {
        if (!client) return notConfigured();
        setRememberMe(true);
        const { data, error } = await client.auth.signUp({
          email: normalizeEmail(email),
          password,
          options: { emailRedirectTo: appUrl('/') },
        });
        if (error) return fail(friendlyAuthError(error));
        // When email confirmation is on, Supabase doesn't return an error for
        // a taken email; it returns a user with no identities instead.
        if (data.user && data.user.identities?.length === 0) {
          return fail(authErrorOf('email-exists'));
        }
        return data.session ? OK : { ok: true, needsConfirmation: true };
      },

      async signOut(everywhere = false) {
        if (!client) return notConfigured();
        writeRecovering(false);
        setRecovering(false);
        const { error } = await client.auth.signOut({ scope: everywhere ? 'global' : 'local' });
        // A local log-out clears this device first, so a failed server call
        // (for example offline) doesn't keep anyone logged in.
        if (error && everywhere) return fail(friendlyAuthError(error));
        return OK;
      },

      async sendPasswordReset(email) {
        if (!client) return notConfigured();
        const { error } = await client.auth.resetPasswordForEmail(normalizeEmail(email), {
          redirectTo: appUrl('reset-password'),
        });
        return error ? fail(friendlyAuthError(error)) : OK;
      },

      async completePasswordReset(newPassword) {
        if (!client) return notConfigured();
        const { error } = await client.auth.updateUser({ password: newPassword });
        if (error) return fail(friendlyAuthError(error));
        writeRecovering(false);
        setRecovering(false);
        return OK;
      },

      async changePassword(currentPassword, newPassword) {
        if (!client) return notConfigured();
        const email = session.user?.email;
        if (!email) return fail(authErrorOf('session-ended'));
        const check = await client.auth.signInWithPassword({ email, password: currentPassword });
        if (check.error) {
          const friendly = friendlyAuthError(check.error);
          return fail(
            friendly.kind === 'invalid-credentials'
              ? { kind: 'invalid-credentials', message: 'Your current password is incorrect.' }
              : friendly,
          );
        }
        const { error } = await client.auth.updateUser({ password: newPassword });
        return error ? fail(friendlyAuthError(error)) : OK;
      },

      async updateName(name) {
        if (!client) return notConfigured();
        // Supabase merges metadata keys; null clears the name. The USER_UPDATED
        // event that follows refreshes `user` everywhere.
        const { error } = await client.auth.updateUser({ data: { name: cleanName(name) || null } });
        return error ? fail(friendlyAuthError(error)) : OK;
      },
    };
  }, [session, recovering]);

  return <AuthContext value={value}>{children}</AuthContext>;
}
