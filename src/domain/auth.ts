/**
 * Sign-up and log-in rules: email checks, password rules and a strength hint.
 *
 * Pure TypeScript, no React or Supabase, so the same rules can be reused in
 * the native apps and tested on their own. Supabase enforces the same password
 * rules on the server (see docs/SUPABASE_SETUP.md), so these are a friendly
 * first check, not the only one.
 */

export const PASSWORD_MIN_LENGTH = 8;

/**
 * Supabase hashes passwords with bcrypt, which only reads the first 72 bytes.
 * Longer passwords are refused rather than silently cut short.
 */
export const PASSWORD_MAX_BYTES = 72;

/** RFC 5321 limit for a whole address. */
export const EMAIL_MAX_LENGTH = 254;

/** Trim and lower-case an email so "  Me@Mail.com " and "me@mail.com" are one account. */
export function normalizeEmail(input: string): string {
  return input.trim().toLowerCase();
}

export type EmailProblem = 'empty' | 'invalid' | 'too-long';

/**
 * A practical check, not the full RFC grammar: one @, something before it,
 * a domain with a dot and a 2+ letter ending, and no spaces.
 */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)*\.[^\s@.]{2,}$/;

export function checkEmail(input: string): EmailProblem | null {
  const email = normalizeEmail(input);
  if (email === '') return 'empty';
  if (email.length > EMAIL_MAX_LENGTH) return 'too-long';
  if (!EMAIL_PATTERN.test(email)) return 'invalid';
  return null;
}

export const EMAIL_MESSAGES: Record<EmailProblem, string> = {
  empty: 'Enter your email address.',
  invalid: 'Enter an email address like name@example.com.',
  'too-long': `Email addresses can be at most ${EMAIL_MAX_LENGTH} characters.`,
};

export type PasswordRuleId = 'length' | 'uppercase' | 'lowercase' | 'number' | 'max';

export interface PasswordRule {
  id: PasswordRuleId;
  label: string;
  met: boolean;
}

export interface PasswordCheck {
  /** Rules to show as a checklist. "max" only appears once it's broken. */
  rules: PasswordRule[];
  valid: boolean;
}

/** UTF-8 byte length, which is what bcrypt counts. */
export function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

/**
 * Password rules for new passwords: 8 to 72 characters with at least one
 * uppercase letter, one lowercase letter and one number. Spaces and symbols
 * are allowed. Passwords are never trimmed.
 */
export function checkPassword(password: string): PasswordCheck {
  const tooLong = byteLength(password) > PASSWORD_MAX_BYTES;
  const rules: PasswordRule[] = [
    {
      id: 'length',
      label: `At least ${PASSWORD_MIN_LENGTH} characters`,
      met: [...password].length >= PASSWORD_MIN_LENGTH,
    },
    { id: 'uppercase', label: 'An uppercase letter (A–Z)', met: /[A-Z]/.test(password) },
    { id: 'lowercase', label: 'A lowercase letter (a–z)', met: /[a-z]/.test(password) },
    { id: 'number', label: 'A number (0–9)', met: /[0-9]/.test(password) },
  ];
  if (tooLong) {
    rules.push({ id: 'max', label: `No more than ${PASSWORD_MAX_BYTES} characters`, met: false });
  }
  return { rules, valid: rules.every((rule) => rule.met) };
}

export type PasswordStrength = 'weak' | 'okay' | 'strong';

/**
 * A rough hint shown under a new password. Anything that breaks a rule is
 * weak; a valid password is strong when it's long or mixes in a symbol.
 */
export function passwordStrength(password: string): PasswordStrength {
  if (!checkPassword(password).valid) return 'weak';
  const length = [...password].length;
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  if (length >= 14 || (length >= 10 && hasSymbol)) return 'strong';
  return 'okay';
}

export const STRENGTH_LABELS: Record<PasswordStrength, string> = {
  weak: 'Weak',
  okay: 'Okay',
  strong: 'Strong',
};

/** After this many wrong passwords in a row, the log-in button rests for a while. */
export const MAX_FAILED_LOGINS = 5;
export const LOGIN_COOLDOWN_SECONDS = 30;

/** Supabase allows one reset email per address per 60 seconds. */
export const RESET_EMAIL_COOLDOWN_SECONDS = 60;
