/**
 * Turns Supabase auth errors into plain sentences for people. Matches on the
 * stable `code` first, then on status and message for older responses.
 */

export type AuthErrorKind =
  | 'email-exists'
  | 'invalid-credentials'
  | 'email-not-confirmed'
  | 'weak-password'
  | 'same-password'
  | 'rate-limited'
  | 'email-rate-limited'
  | 'invalid-email'
  | 'signup-disabled'
  | 'link-expired'
  | 'session-ended'
  | 'network'
  | 'not-configured'
  | 'unknown';

export interface FriendlyAuthError {
  kind: AuthErrorKind;
  message: string;
}

/** The parts of an AuthError we read. Plain objects work too, which keeps tests simple. */
export interface AuthErrorLike {
  name?: string;
  code?: string;
  status?: number;
  message?: string;
}

const MESSAGES: Record<AuthErrorKind, string> = {
  'email-exists': 'An account with this email already exists.',
  'invalid-credentials': 'Email or password is incorrect.',
  'email-not-confirmed': 'Confirm your email first. Check your inbox for the link we sent.',
  'weak-password':
    'Choose a stronger password: at least 8 characters with an uppercase letter, a lowercase letter and a number.',
  'same-password': 'Your new password must be different from your current one.',
  'rate-limited': 'Too many attempts. Wait a few minutes, then try again.',
  'email-rate-limited': 'We just sent an email to this address. Wait a minute, then try again.',
  'invalid-email': 'Enter an email address like name@example.com.',
  'signup-disabled': 'New accounts are turned off right now.',
  'link-expired': 'This link has expired or was already used. Ask for a new one.',
  'session-ended': 'Your session has ended. Log in again.',
  network: "Can't reach CashKnot. Check your internet connection and try again.",
  'not-configured':
    "CashKnot isn't connected to its server yet. See docs/SUPABASE_SETUP.md to finish setup.",
  unknown: 'Something went wrong. Try again.',
};

const CODE_TO_KIND: Record<string, AuthErrorKind> = {
  user_already_exists: 'email-exists',
  email_exists: 'email-exists',
  identity_already_exists: 'email-exists',
  invalid_credentials: 'invalid-credentials',
  email_not_confirmed: 'email-not-confirmed',
  weak_password: 'weak-password',
  same_password: 'same-password',
  over_request_rate_limit: 'rate-limited',
  over_email_send_rate_limit: 'email-rate-limited',
  email_address_invalid: 'invalid-email',
  signup_disabled: 'signup-disabled',
  email_provider_disabled: 'signup-disabled',
  otp_expired: 'link-expired',
  flow_state_expired: 'link-expired',
  flow_state_not_found: 'link-expired',
  session_not_found: 'session-ended',
  session_expired: 'session-ended',
  refresh_token_not_found: 'session-ended',
  refresh_token_already_used: 'session-ended',
};

function kindOf(error: AuthErrorLike): AuthErrorKind {
  const known = error.code ? CODE_TO_KIND[error.code] : undefined;
  if (known) return known;

  const message = (error.message ?? '').toLowerCase();
  if (error.code === 'validation_failed') {
    if (message.includes('password')) return 'weak-password';
    if (message.includes('email')) return 'invalid-email';
  }
  if (
    error.name === 'AuthRetryableFetchError' ||
    message.includes('failed to fetch') ||
    message.includes('networkerror') ||
    message.includes('load failed')
  ) {
    return 'network';
  }
  if (message.includes('already registered') || message.includes('already exists')) {
    return 'email-exists';
  }
  if (message.includes('invalid login credentials')) return 'invalid-credentials';
  if (message.includes('email not confirmed')) return 'email-not-confirmed';
  if (error.status === 429) return 'rate-limited';
  return 'unknown';
}

export function friendlyAuthError(error: AuthErrorLike): FriendlyAuthError {
  const kind = kindOf(error);
  return { kind, message: MESSAGES[kind] };
}

export function authErrorOf(kind: AuthErrorKind): FriendlyAuthError {
  return { kind, message: MESSAGES[kind] };
}
