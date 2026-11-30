import { useSyncExternalStore } from 'react';

/** True while the media query matches; follows live window resizing. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** The spec's desktop layout starts at 1024px. */
export const DESKTOP = '(min-width: 1024px)';
