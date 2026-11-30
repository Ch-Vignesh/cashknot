import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeAuth, renderWithAuth } from '../test/auth';
import { AppShell } from './AppShell';

function renderShellAt(path: string, auth = fakeAuth()) {
  return renderWithAuth(
    [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <p>Home screen</p> },
          { path: 'calendar', element: <p>Calendar screen</p> },
          { path: 'insights', element: <p>Insights screen</p> },
          { path: 'accounts', element: <p>Accounts screen</p> },
          { path: 'add', element: <p>Add screen</p> },
        ],
      },
      { path: '/login', element: <p>Login screen</p> },
    ],
    { auth, path, data: {} },
  );
}

describe('AppShell', () => {
  it('links to every main screen', async () => {
    renderShellAt('/');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'Home',
      'Calendar',
      'Insights',
      'Accounts',
    ]);
    expect(within(nav).getByRole('link', { name: 'Calendar' })).toHaveAttribute(
      'href',
      '/calendar',
    );
  });

  it('marks the current screen', async () => {
    renderShellAt('/insights');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Insights' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    expect(screen.getByText('Insights screen')).toBeInTheDocument();
  });

  it('offers Add entry and a skip link', async () => {
    renderShellAt('/');
    expect(await screen.findByRole('link', { name: 'Add entry' })).toHaveAttribute('href', '/add');
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });

  it('shows who is logged in and logs out', async () => {
    const user = userEvent.setup();
    const auth = fakeAuth();
    const { router } = renderShellAt('/calendar', auth);
    expect(await screen.findByText('vignesh@example.com')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Log out' }));
    expect(auth.signOut).toHaveBeenCalledWith(false);
    expect(await screen.findByText('Login screen')).toBeInTheDocument();
    expect(router.state.location.state).toEqual({ notice: "You've logged out." });
  });

  it('shows local mode instead of Log out before Supabase is set up', async () => {
    renderShellAt('/', fakeAuth({ configured: false, status: 'signed-out', user: null }));
    expect(await screen.findByText('Saved in this browser')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument();
  });
});
