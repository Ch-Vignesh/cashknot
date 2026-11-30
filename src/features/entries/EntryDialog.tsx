import { useEffect, useId, useRef } from 'react';
import { useSnapshot } from '../../data/dataContext';
import { CloseIcon } from '../../ui/icons';
import { useEditor } from './editor';
import { EntryForm } from './EntryForm';
import styles from './EntryDialog.module.css';

/**
 * The Add / Edit pop-up. Full screen on phones (the Add artboard); a panel
 * from the right on tablets and desktops (spec, Responsive layout). Uses the
 * native <dialog>, so focus stays inside and the page behind is inert.
 */
export function EntryDialog() {
  const { target, close, openKey } = useEditor();
  const { entries } = useSnapshot();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const isOpen = target !== null;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
      // New entries start in the amount field, for "log it in under 10 seconds".
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen, openKey]);

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isOpen]);

  const entry = target?.entryId
    ? entries.find((e) => e.id === target.entryId && e.deletedAt === null)
    : undefined;
  const missing = Boolean(target?.entryId) && !entry;
  const title = missing ? 'Entry not found' : entry ? 'Edit entry' : 'New entry';

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Esc: close through history, so Back and Esc behave the same.
        event.preventDefault();
        close();
      }}
    >
      {target ? (
        <div className={styles.inner}>
          <header className={styles.header}>
            <button type="button" className={styles.close} aria-label="Close" onClick={close}>
              <CloseIcon size={20} />
            </button>
            <h2 id={titleId} className={styles.title}>
              {title}
            </h2>
            <span className={styles.spacer} aria-hidden="true" />
          </header>
          {missing ? (
            <p className={styles.missing}>
              This entry doesn’t exist any more. It may have been deleted.
            </p>
          ) : (
            <EntryForm
              key={openKey}
              entry={entry}
              initialDate={target.date}
              initialKind={target.kind}
              autoFocusAmount={!entry}
              onDone={close}
              onCancel={close}
            />
          )}
        </div>
      ) : null}
    </dialog>
  );
}
