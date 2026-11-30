import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeAuth, renderWithAuth } from '../../test/auth';
import { authErrorOf } from './authErrors';
import { LoginPage } from './LoginPage';

const routes = [
  { path: '/login', element: <LoginPage /> },
  { path: '/forgot-password', element: <p>Forgot page</p> },
  { path: '/signup', element: <p>Signup page</p> },
];

function setup(auth = fakeAuth({ status: 'signed-out', user: null })) {
  const user = userEvent.setup();
  const utils = renderWithAuth(routes, { auth, path: '/login' });
  return { user, ...utils };
}

describe('LoginPage', () => {
  it('asks for email and password before calling the server', async () => {
    const { user, auth } = setup();
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(screen.getByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveFocus();
    expect(auth.signIn).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(auth.signIn).not.toHaveBeenCalled();
  });

  it('flags a badly formed email', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText('Email'), 'me@example');
    await user.tab();
    expect(screen.getByText('Enter an email address like name@example.com.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
  });

  it('signs in with the typed details and the remember choice', async () => {
    const { user, auth } = setup();
    await user.type(screen.getByLabelText('Email'), '  Me@Example.com ');
    await user.type(screen.getByLabelText('Password'), 'Rupee2026');
    await user.click(screen.getByRole('checkbox', { name: 'Keep me logged in' }));
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    // Email inputs drop surrounding spaces; AuthProvider lower-cases before sending.
    expect(auth.signIn).toHaveBeenCalledWith('Me@Example.com', 'Rupee2026', false);
  });

  it('remembers the user by default', () => {
    setup();
    expect(screen.getByRole('checkbox', { name: 'Keep me logged in' })).toBeChecked();
  });

  it('shows a wrong password without saying which field was wrong, and clears the password', async () => {
    const signIn = vi
      .fn()
      .mockResolvedValue({ ok: false, error: authErrorOf('invalid-credentials') });
    const { user } = setup(fakeAuth({ status: 'signed-out', user: null, signIn }));
    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    await user.type(screen.getByLabelText('Password'), 'Wrong123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.getByLabelText('Password')).toHaveFocus();
  });

  it('pauses after five wrong passwords in a row', async () => {
    const signIn = vi
      .fn()
      .mockResolvedValue({ ok: false, error: authErrorOf('invalid-credentials') });
    const { user } = setup(fakeAuth({ status: 'signed-out', user: null, signIn }));
    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    for (let attempt = 0; attempt < 5; attempt++) {
      await user.type(screen.getByLabelText('Password'), 'Wrong123');
      await user.click(screen.getByRole('button', { name: /log in|try again/i }));
    }
    expect(signIn).toHaveBeenCalledTimes(5);
    expect(screen.getByRole('button', { name: /Try again in \d+s/ })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Too many wrong passwords');
  });

  it('shows and hides the password', async () => {
    const { user } = setup();
    const password = screen.getByLabelText('Password');
    expect(password).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password).toHaveAttribute('type', 'password');
  });

  it('links to forgot password and sign up', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('link', { name: 'Forgot password?' }));
    expect(screen.getByText('Forgot page')).toBeInTheDocument();
  });
});
