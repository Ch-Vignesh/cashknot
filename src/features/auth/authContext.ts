import { createContext, useContext } from 'react';
import type { FriendlyAuthError } from './authErrors';

export type AuthStatus = 'loading' | 'signed-in' | 'signed-out';

export interface AuthUser {
  id: string;
  email: string;
  /** Display name from Profile and settings; null until one is set. */
  name: string | null;
  /** ISO timestamps from Supabase, for "Member since" and "Last login". */
  createdAt: string | null;
  lastSignInAt: string | null;
}

export type AuthResult =
  | {
      ok: true;
      /** Set when email confirmation is on and the user must click a link first. */
      needsConfirmation?: boolean;
    }
  | { ok: false; error: FriendlyAuthError };

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  /** False until VITE_SUPABASE_URL and a key are set. */
  configured: boolean;
  /** True after a password reset link signs the user in, until they set a new password. */
  recovering: boolean;
  signIn(email: string, password: string, remember: boolean): Promise<AuthResult>;
  signUp(email: string, password: string): Promise<AuthResult>;
  /** Logs out this device, or every device when `everywhere` is true. */
  signOut(everywhere?: boolean): Promise<AuthResult>;
  sendPasswordReset(email: string): Promise<AuthResult>;
  /** Sets a new password after a reset link. No current password is needed. */
  completePasswordReset(newPassword: string): Promise<AuthResult>;
  /** Checks the current password, then sets the new one. */
  changePassword(currentPassword: string, newPassword: string): Promise<AuthResult>;
  /** Saves the display name with the login. An empty name removes it. */
  updateName(name: string): Promise<AuthResult>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
