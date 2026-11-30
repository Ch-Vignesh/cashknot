import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SAMPLE_ACCOUNTS, SAMPLE_ENTRIES, SAMPLE_TAGS, sampleSettings } from '../../domain/sample';
import { fakeAuth, renderWithAuth } from '../../test/auth';
import type { AuthContextValue } from '../auth/authContext';
import { ProfilePage } from './ProfilePage';

const data = {
  accounts: [...SAMPLE_ACCOUNTS],
  tags: [...SAMPLE_TAGS],
  entries: [...SAMPLE_ENTRIES],
  settings: { ...sampleSettings(), onboarded: true },
};

function renderProfile(auth: AuthContextValue = fakeAuth()) {
  const user = userEvent.setup();
  const utils = renderWithAuth(
    [
      { path: '/profile', element: <ProfilePage /> },
      { path: '/login', element: <p>Login screen</p> },
    ],
    { auth, path: '/profile', data },
  );
  return { user, ...utils };
}

describe('Profile and settings', () => {
  it('shows who is logged in and the account info', async () => {
    renderProfile();
    const card = await screen.findByRole('region', { name: 'Your profile' });
    expect(within(card).getByText('Add your name')).toBeInTheDocument();
    expect(within(card).getByText('vignesh@example.com')).toBeInTheDocument();

    const info = screen.getByRole('region', { name: 'Account info' });
    expect(within(info).getByText('28 Nov 2026')).toBeInTheDocument();
    // 14:05 UTC is 7:35 pm in India (tests run in Asia/Kolkata).
    expect(within(info).getByText('30 Nov 2026, 7:35 pm')).toBeInTheDocument();
    const entries = SAMPLE_ENTRIES.filter((e) => e.deletedAt === null).length;
    expect(within(info).getByText(new RegExp(`^${entries} entries · `))).toBeInTheDocument();
  });

  it('saves a name', async () => {
    const auth = fakeAuth();
    const { user } = renderProfile(auth);
    await user.click(await screen.findByRole('button', { name: /^Name/ }));
    await user.type(screen.getByLabelText('Your name'), '  Vignesh   C ');
    await user.click(screen.getByRole('button', { name: 'Save name' }));
    expect(auth.updateName).toHaveBeenCalledWith('  Vignesh   C ');
    expect(await screen.findByText('Name saved.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your name')).not.toBeInTheDocument();
  });

  it('refuses a name that is too long, without saving', async () => {
    const auth = fakeAuth();
    const { user } = renderProfile(auth);
    await user.click(await screen.findByRole('button', { name: /^Name/ }));
    await user.type(screen.getByLabelText('Your name'), 'a'.repeat(41));
    expect(screen.getByText('Use 40 characters or fewer.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save name' }));
    expect(auth.updateName).not.toHaveBeenCalled();
  });

  it('shows the saved name', async () => {
    const auth = fakeAuth();
    renderProfile({ ...auth, user: { ...auth.user!, name: 'Vignesh C' } });
    const card = await screen.findByRole('region', { name: 'Your profile' });
    expect(within(card).getByText('Vignesh C')).toBeInTheDocument();
    expect(within(card).getByText('V')).toBeInTheDocument();
  });

  it('is light by default; Dark is a choice remembered on this device', async () => {
    const { user } = renderProfile();
    const appearance = await screen.findByLabelText('Appearance');
    expect(appearance).toHaveValue('light');
    expect(
      within(appearance)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Light', 'Dark']);

    await user.selectOptions(appearance, 'dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('cashknot.theme')).toBe('dark');

    await user.selectOptions(appearance, 'light');
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(window.localStorage.getItem('cashknot.theme')).toBeNull();
  });

  it('keeps the moved preferences working', async () => {
    const { user, backend } = renderProfile();
    await user.selectOptions(await screen.findByLabelText('Weeks start on'), '1');
    await vi.waitFor(() => expect(backend!.snapshot.settings.weekStartsOn).toBe(1));
  });

  it('logs out', async () => {
    const auth = fakeAuth();
    const { user, router } = renderProfile(auth);
    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    expect(auth.signOut).toHaveBeenCalledWith(false);
    expect(await screen.findByText('Login screen')).toBeInTheDocument();
    expect(router.state.location.state).toEqual({ notice: "You've logged out." });
  });

  it('explains local mode and has no log out before Supabase is set up', async () => {
    renderProfile(fakeAuth({ configured: false, status: 'signed-out', user: null }));
    expect(await screen.findByText('Login isn’t switched on yet')).toBeVisible();
    expect(screen.getByText('Stored in this browser')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Name/ })).not.toBeInTheDocument();
  });
});
