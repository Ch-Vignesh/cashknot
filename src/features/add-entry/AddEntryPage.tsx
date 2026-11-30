import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useSnapshot } from '../../data/dataContext';
import { isLocalDate } from '../../domain/dates';
import type { EntryKind } from '../../domain/types';
import { CloseIcon } from '../../ui/icons';
import { Panel } from '../../ui/Panel';
import { EntryForm } from '../entries/EntryForm';
import styles from './AddEntryPage.module.css';

/** Go back where the user came from, or Home when they opened this page directly. */
function useClose() {
  const navigate = useNavigate();
  const location = useLocation();
  return () => {
    if (location.key === 'default') navigate('/', { replace: true });
    else navigate(-1);
  };
}

function EditorFrame({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className={styles.frame}>
      <title>{`${title} · CashKnot`}</title>
      <header className={styles.header}>
        <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
          <CloseIcon size={20} />
        </button>
        <h1 className={styles.title}>{title}</h1>
        <span className={styles.spacer} aria-hidden="true" />
      </header>
      {children}
    </div>
  );
}

const KINDS: readonly EntryKind[] = ['spent', 'received', 'transfer'];

/** New entry. `?date=2026-11-08` comes from a calendar day; `?kind=transfer` preselects the type. */
export function AddEntryPage() {
  const [params] = useSearchParams();
  const close = useClose();
  const date = params.get('date');
  const kind = params.get('kind') as EntryKind | null;
  return (
    <EditorFrame title="New entry" onClose={close}>
      <EntryForm
        initialDate={date && isLocalDate(date) ? date : undefined}
        initialKind={kind && KINDS.includes(kind) ? kind : undefined}
        onDone={close}
        onCancel={close}
      />
    </EditorFrame>
  );
}

export function EditEntryPage() {
  const { id } = useParams();
  const { entries } = useSnapshot();
  const close = useClose();
  const entry = entries.find((e) => e.id === id && e.deletedAt === null);

  if (!entry) {
    return (
      <EditorFrame title="Entry not found" onClose={close}>
        <Panel>
          <p>
            This entry doesn't exist or was deleted. <Link to="/">Go to Home</Link>
          </p>
        </Panel>
      </EditorFrame>
    );
  }

  return (
    <EditorFrame title="Edit entry" onClose={close}>
      <EntryForm key={entry.id} entry={entry} onDone={close} onCancel={close} />
    </EditorFrame>
  );
}
