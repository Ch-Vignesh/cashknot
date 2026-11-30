import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { useData } from '../data/dataContext';
import { shiftMonth } from '../domain/calc';
import { useEditor } from '../features/entries/editor';
import { toggleHideAmounts } from '../ui/preferences';

const MONTH_SCREENS = ['/', '/calendar', '/insights'];

/**
 * Desktop shortcuts from the spec: N opens a new entry (Quick add on Home),
 * H hides or shows amounts,
 * ← and → change month on Home, Calendar and Insights. Nothing fires while
 * typing in a field, and N can be turned off in settings (WCAG 2.1.4).
 * Enter saves and Esc closes inside the entry form itself.
 */
export function useShortcuts() {
  const { open: openEditor } = useEditor();
  const { pathname } = useLocation();
  const { state, month, setMonth } = useData();
  const shortcutsEnabled = state.data.settings.shortcutsEnabled;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, select, dialog, [contenteditable="true"], [role="dialog"]',
        )
      ) {
        return;
      }
      if ((event.key === 'h' || event.key === 'H') && shortcutsEnabled) {
        event.preventDefault();
        toggleHideAmounts();
        return;
      }
      if ((event.key === 'n' || event.key === 'N') && shortcutsEnabled) {
        event.preventDefault();
        const quickAdd = document.querySelector<HTMLInputElement>('[data-quick-add]');
        if (quickAdd) quickAdd.focus();
        else openEditor({});
        return;
      }
      if (
        (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
        MONTH_SCREENS.includes(pathname)
      ) {
        event.preventDefault();
        setMonth(shiftMonth(month, event.key === 'ArrowLeft' ? -1 : 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openEditor, pathname, month, setMonth, shortcutsEnabled]);
}
