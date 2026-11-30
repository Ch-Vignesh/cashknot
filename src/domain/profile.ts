/**
 * The person's display name: how it's cleaned, checked and shown.
 *
 * Pure TypeScript, no React or Supabase. The name is saved with the login
 * (Supabase user metadata), not with the expense data.
 */

export const NAME_MAX_LENGTH = 40;

/** Trims and collapses inner spaces: "  Vignesh   C " → "Vignesh C". */
export function cleanName(input: string): string {
  return input.trim().replace(/\s+/g, ' ');
}

export type NameProblem = 'too-long';

/** An empty name is fine: it removes the name. */
export function checkName(input: string): NameProblem | null {
  return Array.from(cleanName(input)).length > NAME_MAX_LENGTH ? 'too-long' : null;
}

export const NAME_MESSAGES: Record<NameProblem, string> = {
  'too-long': `Use ${NAME_MAX_LENGTH} characters or fewer.`,
};

/** "Vignesh Chinthakuntla" → "Vignesh". */
export function firstName(name: string | null | undefined): string {
  return cleanName(name ?? '').split(' ')[0] ?? '';
}

/** The greeting on Home: "Hi, Vignesh", or "Hi there" without a name. */
export function greeting(name: string | null | undefined): string {
  const first = firstName(name);
  return first ? `Hi, ${first}` : 'Hi there';
}

/** One letter for the avatar: from the name, else the email, else "?". */
export function initialOf(name: string | null | undefined, email?: string | null): string {
  const source = cleanName(name ?? '') || (email ?? '').trim();
  const [first] = Array.from(source);
  return first ? first.toLocaleUpperCase('en-IN') : '?';
}
