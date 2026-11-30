import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { EntryKind, LocalDate } from '../../domain/types';

/** What the entry pop-up should show: an entry to edit, or a new one (optionally on a day). */
export interface EditorTarget {
  entryId?: string;
  date?: LocalDate;
  kind?: EntryKind;
}

interface EditorLocationState {
  editor?: EditorTarget;
}

/**
 * Opens the entry pop-up on the current page. It's a history entry with the
 * same address, so the phone's back gesture closes it and the page behind
 * keeps its state (the selected calendar day, the scroll position).
 */
export function useEditor() {
  const location = useLocation();
  const navigate = useNavigate();
  const target = (location.state as EditorLocationState | null)?.editor ?? null;
  const { pathname, search, key } = location;

  const open = useCallback(
    (next: EditorTarget) => navigate({ pathname, search }, { state: { editor: next } }),
    [navigate, pathname, search],
  );

  const close = useCallback(() => {
    // Opened by a reload or a shared link: there's nothing to go back to.
    if (key === 'default') navigate({ pathname, search }, { replace: true, state: null });
    else navigate(-1);
  }, [navigate, pathname, search, key]);

  return { target, open, close, openKey: key };
}
