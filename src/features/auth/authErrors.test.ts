import { describe, expect, it } from 'vitest';
import { friendlyAuthError } from './authErrors';

describe('friendlyAuthError', () => {
  it('reports an email that is already registered', () => {
    expect(friendlyAuthError({ code: 'user_already_exists', status: 422 })).toEqual({
      kind: 'email-exists',
      message: 'An account with this email already exists.',
    });
    expect(friendlyAuthError({ message: 'User already registered' }).kind).toBe('email-exists');
  });

  it("doesn't say which of email or password was wrong", () => {
    const error = friendlyAuthError({ code: 'invalid_credentials', status: 400 });
    expect(error.message).toBe('Email or password is incorrect.');
  });

  it('spots network failures', () => {
    expect(friendlyAuthError({ name: 'AuthRetryableFetchError', status: 0 }).kind).toBe('network');
    expect(friendlyAuthError({ message: 'TypeError: Failed to fetch' }).kind).toBe('network');
  });

  it('maps rate limits, expired links and weak passwords', () => {
    expect(friendlyAuthError({ code: 'over_email_send_rate_limit' }).kind).toBe(
      'email-rate-limited',
    );
    expect(friendlyAuthError({ status: 429 }).kind).toBe('rate-limited');
    expect(friendlyAuthError({ code: 'otp_expired' }).kind).toBe('link-expired');
    expect(friendlyAuthError({ code: 'weak_password' }).kind).toBe('weak-password');
    expect(friendlyAuthError({ code: 'same_password' }).kind).toBe('same-password');
  });

  it('falls back to a generic message', () => {
    expect(friendlyAuthError({ message: 'boom' })).toEqual({
      kind: 'unknown',
      message: 'Something went wrong. Try again.',
    });
  });
});
