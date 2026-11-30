import { useMemo } from 'react';
import { Outlet } from 'react-router';
import { useAuth } from '../features/auth/authContext';
import { DataProvider } from './DataProvider';
import { createLocalBackend } from './localBackend';

/**
 * Gives the app the current user's data. For now every user's data is kept
 * in this browser; the Supabase backend replaces createLocalBackend() once
 * login is switched on (see PLAN.md).
 */
export function UserData() {
  const { user } = useAuth();
  const key = user?.id ?? 'local';
  const backend = useMemo(() => createLocalBackend(), []);
  return (
    <DataProvider key={key} backend={backend}>
      <Outlet />
    </DataProvider>
  );
}
