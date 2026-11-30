import { useMemo } from 'react';
import { Outlet } from 'react-router';
import { useAuth } from '../features/auth/authContext';
import { supabase } from '../lib/supabase';
import { DataProvider } from './DataProvider';
import { createLocalBackend } from './localBackend';
import { withOfflineSupport } from './offlineBackend';
import { createOfflineStorage } from './offlineStorage';
import { createSupabaseBackend } from './supabaseBackend';

/**
 * Gives the app the current user's data: their Supabase account when logged
 * in (with a copy and an outbox on this device, so it works offline), or this
 * browser's IndexedDB in local mode (no Supabase keys). A new user gets a
 * fresh store, so nothing carries over between accounts.
 */
export function UserData() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const backend = useMemo(
    () =>
      supabase && userId
        ? withOfflineSupport(createSupabaseBackend(supabase, userId), createOfflineStorage(userId))
        : createLocalBackend(),
    [userId],
  );
  return (
    <DataProvider key={userId ?? 'local'} backend={backend}>
      <Outlet />
    </DataProvider>
  );
}
