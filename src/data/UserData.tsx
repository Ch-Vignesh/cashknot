import { useMemo } from 'react';
import { Outlet } from 'react-router';
import { useAuth } from '../features/auth/authContext';
import { supabase } from '../lib/supabase';
import { DataProvider } from './DataProvider';
import { createLocalBackend } from './localBackend';
import { createSupabaseBackend } from './supabaseBackend';

/**
 * Gives the app the current user's data: their Supabase account when logged
 * in, or this browser's IndexedDB in local mode (no Supabase keys). A new
 * user gets a fresh store, so nothing carries over between accounts.
 */
export function UserData() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const backend = useMemo(
    () => (supabase && userId ? createSupabaseBackend(supabase, userId) : createLocalBackend()),
    [userId],
  );
  return (
    <DataProvider key={userId ?? 'local'} backend={backend}>
      <Outlet />
    </DataProvider>
  );
}
