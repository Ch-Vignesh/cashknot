import { initialOf } from '../domain/profile';
import { UserIcon } from './icons';
import styles from './Avatar.module.css';

interface AvatarProps {
  name?: string | null;
  email?: string | null;
  /** sm 32px (Home, sidebar), md 42px, lg 64px (Profile and settings). */
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const ICON_SIZES = { sm: 18, md: 22, lg: 30 } as const;

/**
 * The person's initial on the primary purple, as in the auth screens. Shows a
 * person outline when there's no name or email (local mode). Decorative:
 * whatever wraps it gives the accessible name.
 */
export function Avatar({ name, email, size = 'md', className }: AvatarProps) {
  const known = Boolean((name ?? '').trim() || (email ?? '').trim());
  return (
    <span className={`${styles.avatar} ${styles[size]} ${className ?? ''}`} aria-hidden="true">
      {known ? initialOf(name, email) : <UserIcon size={ICON_SIZES[size]} />}
    </span>
  );
}
