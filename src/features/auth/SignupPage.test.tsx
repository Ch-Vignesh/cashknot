import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeAuth, renderWithAuth } from '../../test/auth';
import { authErrorOf } from './authErrors';
import { SignupPage } from './SignupPage';

const routes = [
  { path: '/signup', element: <SignupPage /> },
  { path: '/login', element: <p>Login page</p> },
  { path: '/forgot-password', element: <p>Forgot page</p> },
];

function setup(auth = fakeAuth({ status: 'signed-out', user: null })) {
  const user = userEvent.setup();
  const utils = renderWithAuth(routes, { auth, path: '/signup' });
  return { user, ...utils };
}

async function fill(
  user: ReturnType<typeof userEvent.setup>,
  {
    email = 'me@example.com',
    password = 'Rupee2026',
    confirm,
  }: { email?: string; password?: string; confirm?: string } = {},
) {
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.type(screen.getByLabelText('Confirm password'), confirm ?? password);
}

describe('SignupPage', () => {
  it('ticks off the password rules as you type', async () => {
    const { user } = setup();
    const rules = screen.getByRole('list', { name: 'Password rules' });
    expect(within(rules).getAllByText(/not yet/)).toHaveLength(4);

    await user.type(screen.getByLabelText('Password'), 'rupee');
    expect(within(rules).getByText('A lowercase letter (a–z)').parentElement).toHaveTextContent(
      'done',
    );
    expect(within(rules).getAllByText(/not yet/)).toHaveLength(3);

    await user.type(screen.getByLabelText('Password'), 'R2026');
    expect(within(rules).queryAllByText(/not yet/)).toHaveLength(0);
    expect(screen.getByText('Strength:')).toHaveTextContent('Okay');
  });

  it("won't submit a password that breaks the rules", async () => {
    const { user, auth } = setup();
    await fill(user, { password: 'password', confirm: 'password' });
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByText("Your password doesn't meet all the rules yet.")).toBeInTheDocument();
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it('checks the two passwords match', async () => {
    const { user, auth } = setup();
    await fill(user, { password: 'Rupee2026', confirm: 'Rupee2027' });
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByText("Passwords don't match.")).toBeInTheDocument();
    expect(screen.getByLabelText('Confirm password')).toHaveFocus();
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it('creates the account', async () => {
    const { user, auth } = setup();
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(auth.signUp).toHaveBeenCalledWith('me@example.com', 'Rupee2026');
  });

  it('says when the email already has an account, with ways forward', async () => {
    const signUp = vi.fn().mockResolvedValue({ ok: false, error: authErrorOf('email-exists') });
    const { user } = setup(fakeAuth({ status: 'signed-out', user: null, signUp }));
    await fill(user, { email: 'Taken@Example.com' });
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('An account with this email already exists.');
    expect(screen.getByText('This email already has an account.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveFocus();

    await user.click(within(alert).getByRole('link', { name: 'Log in instead' }));
    expect(screen.getByText('Login page')).toBeInTheDocument();
  });

  it('asks the user to confirm their email when Supabase requires it', async () => {
    const signUp = vi.fn().mockResolvedValue({ ok: true, needsConfirmation: true });
    const { user } = setup(fakeAuth({ status: 'signed-out', user: null, signUp }));
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('heading', { name: 'Confirm your email' })).toBeInTheDocument();
    expect(screen.getByText('me@example.com')).toBeInTheDocument();
  });
});
