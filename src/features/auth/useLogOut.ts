import { useState } from 'react';
import { useNavigate } from 'react-router';
import { clearOfflineData } from '../../data/offlineStorage';
import { useAuth } from './authContext';
import type { FriendlyAuthError } from './authErrors';

/**
 * Logs out and lands on the log-in screen with a confirmation. "Everywhere"
 * also ends the sessions on the user's other phones and browsers.
 */
export function useLogOut() {
  const { signOut, user } = useAuth();
  const navigate = useNavigate();
  const [pending, setPending] = useState<'here' | 'everywhere' | null>(null);
  const [error, setError] = useState<FriendlyAuthError | null>(null);

  async function logOut(everywhere = false) {
    setPending(everywhere ? 'everywhere' : 'here');
    setError(null);
    const result = await signOut(everywhere);
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    // Nothing about this account stays in the browser.
    if (user) void clearOfflineData(user.id);
    navigate('/login', {
      replace: true,
      state: {
        notice: everywhere ? "You've logged out on all your devices." : "You've logged out.",
      },
    });
  }

  return { logOut, pending, error };
}
