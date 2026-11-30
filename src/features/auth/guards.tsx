import { Navigate, Outlet, useLocation, type Location } from 'react-router';
import { useAuth } from './authContext';
import { AuthSplash } from './AuthSplash';

/** Where to go after logging in: the page that sent the user to log in, or Home. */
export interface FromState {
  from?: Pick<Location, 'pathname' | 'search' | 'hash'>;
}

/**
 * The app itself: logged-out visitors are sent to log in, then brought back.
 * Until Supabase is configured the app runs in local mode: no login, and the
 * data stays in this browser.
 */
export function RequireAuth() {
  const { status, configured } = useAuth();
  const location = useLocation();
  if (!configured) return <Outlet />;
  if (status === 'loading') return <AuthSplash />;
  if (status === 'signed-out') {
    const state: FromState = { from: location };
    return <Navigate to="/login" replace state={state} />;
  }
  return <Outlet />;
}

/** Log in, sign up and forgot password: a logged-in user goes straight to the app. */
export function PublicOnly() {
  const { status, configured } = useAuth();
  const location = useLocation();
  if (!configured) return <Navigate to="/" replace />;
  if (status === 'loading') return <AuthSplash />;
  if (status === 'signed-in') {
    const from = (location.state as FromState | null)?.from;
    const to = from ? `${from.pathname}${from.search ?? ''}${from.hash ?? ''}` : '/';
    return <Navigate to={to} replace />;
  }
  return <Outlet />;
}
