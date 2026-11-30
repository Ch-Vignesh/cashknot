import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { fakeAuth, renderWithAuth } from '../../test/auth';
import { PublicOnly, RequireAuth } from './guards';

const routes = [
  {
    element: <PublicOnly />,
    children: [{ path: '/login', element: <p>Login page</p> }],
  },
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <p>Home page</p> },
      { path: '/calendar', element: <p>Calendar page</p> },
    ],
  },
];

describe('route guards', () => {
  it('sends a logged-out visitor to log in', () => {
    const { router } = renderWithAuth(routes, {
      auth: fakeAuth({ status: 'signed-out', user: null }),
      path: '/calendar',
    });
    expect(screen.getByText('Login page')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.state).toMatchObject({ from: { pathname: '/calendar' } });
  });

  it('shows a loading screen while the saved session is read', () => {
    renderWithAuth(routes, { auth: fakeAuth({ status: 'loading', user: null }), path: '/' });
    expect(screen.getByText('Loading CashKnot…')).toBeInTheDocument();
    expect(screen.queryByText('Home page')).not.toBeInTheDocument();
    expect(screen.queryByText('Login page')).not.toBeInTheDocument();
  });

  it('keeps a logged-in user in the app', () => {
    renderWithAuth(routes, { path: '/calendar' });
    expect(screen.getByText('Calendar page')).toBeInTheDocument();
  });

  it('sends a logged-in user away from the log-in page', () => {
    const { router } = renderWithAuth(routes, { path: '/login' });
    expect(screen.getByText('Home page')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('runs in local mode, with no login, until Supabase is configured', () => {
    const local = fakeAuth({ configured: false, status: 'signed-out', user: null });
    renderWithAuth(routes, { auth: local, path: '/calendar' });
    expect(screen.getByText('Calendar page')).toBeInTheDocument();
  });

  it('sends local mode away from the log-in page', () => {
    const local = fakeAuth({ configured: false, status: 'signed-out', user: null });
    const { router } = renderWithAuth(routes, { auth: local, path: '/login' });
    expect(router.state.location.pathname).toBe('/');
  });
});
