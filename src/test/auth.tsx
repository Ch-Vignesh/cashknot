import { render } from '@testing-library/react';
import { createMemoryRouter, Outlet, RouterProvider, type RouteObject } from 'react-router';
import { vi } from 'vitest';
import type { Snapshot } from '../data/backend';
import { DataProvider } from '../data/DataProvider';
import { createMemoryBackend, type MemoryBackend } from '../data/memoryBackend';
import { AuthContext, type AuthContextValue } from '../features/auth/authContext';
import { ToastProvider } from '../ui/ToastProvider';

/** An auth context with every action mocked to succeed. Override what a test needs. */
export function fakeAuth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    status: 'signed-in',
    user: {
      id: 'user-1',
      email: 'vignesh@example.com',
      name: null,
      createdAt: '2026-11-28T09:30:00Z',
      lastSignInAt: '2026-11-30T14:05:00Z',
    },
    configured: true,
    recovering: false,
    signIn: vi.fn().mockResolvedValue({ ok: true }),
    signUp: vi.fn().mockResolvedValue({ ok: true }),
    signOut: vi.fn().mockResolvedValue({ ok: true }),
    sendPasswordReset: vi.fn().mockResolvedValue({ ok: true }),
    completePasswordReset: vi.fn().mockResolvedValue({ ok: true }),
    changePassword: vi.fn().mockResolvedValue({ ok: true }),
    updateName: vi.fn().mockResolvedValue({ ok: true }),
    ...overrides,
  };
}

interface RenderOptions {
  auth?: AuthContextValue;
  path?: string;
  /** Wrap the routes in a DataProvider backed by memory, starting with this data. */
  data?: Partial<Snapshot>;
}

/** Renders routes in a memory router with the given auth state (and data, if asked). */
export function renderWithAuth(
  routes: RouteObject[],
  { auth = fakeAuth(), path = '/', data }: RenderOptions = {},
) {
  let backend: MemoryBackend | undefined;
  let wrapped = routes;
  if (data) {
    const memory = createMemoryBackend(data);
    backend = memory;
    wrapped = [
      {
        element: (
          <DataProvider backend={memory}>
            <Outlet />
          </DataProvider>
        ),
        children: routes,
      },
    ];
  }
  const router = createMemoryRouter(wrapped, { initialEntries: [path] });
  const result = render(
    <AuthContext value={auth}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </AuthContext>,
  );
  return { ...result, router, auth, backend };
}
