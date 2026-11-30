import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Snapshot } from '../../data/backend';
import { useData } from '../../data/dataContext';
import { Button } from '../../ui/Button';
import { Notice } from '../../ui/Notice';
import { useToast } from '../../ui/toastContext';
import { useAuth } from '../auth/authContext';
import styles from './LocalDataOffer.module.css';
import { browserDataSource, type LocalDataSource } from './localDataSource';

interface Counts {
  entries: number;
  accounts: number;
  repeats: number;
}

function countsOf(snapshot: Snapshot): Counts {
  return {
    entries: snapshot.entries.filter((e) => e.deletedAt === null).length,
    accounts: snapshot.accounts.length,
    repeats: snapshot.repeatRules.length,
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function describe(c: Counts): string {
  const parts = [
    c.entries ? plural(c.entries, 'entry', 'entries') : null,
    c.accounts ? plural(c.accounts, 'account', 'accounts') : null,
    c.repeats ? plural(c.repeats, 'repeating entry', 'repeating entries') : null,
  ].filter(Boolean) as string[];
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

const dismissKey = (userId: string) => `cashknot.localOffer.dismissed.${userId}`;

function readDismissed(userId: string | undefined): boolean {
  if (!userId) return false;
  try {
    return window.localStorage.getItem(dismissKey(userId)) === '1';
  } catch {
    return false;
  }
}

/**
 * "Move this browser's data into your account": shown after login when this
 * browser still holds entries or accounts from local mode. On Home and first
 * run it can be put off with Not now; Backup and data always offers it.
 */
export function LocalDataOffer({
  place,
  source = browserDataSource,
}: {
  place: 'home' | 'welcome' | 'backup';
  source?: LocalDataSource;
}) {
  const { store } = useData();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [local, setLocal] = useState<{ snapshot: Snapshot; counts: Counts } | null>(null);
  const [dismissed, setDismissed] = useState(() => readDismissed(user?.id));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isAccount = store.backendKind === 'account';

  useEffect(() => {
    if (!isAccount) return;
    let active = true;
    void source.load().then((snapshot) => {
      if (!active || !snapshot) return;
      const counts = countsOf(snapshot);
      if (counts.entries + counts.accounts + counts.repeats > 0) setLocal({ snapshot, counts });
    });
    return () => {
      active = false;
    };
  }, [isAccount, source]);

  if (!local || (dismissed && place !== 'backup')) return null;
  const what = describe(local.counts);

  async function move() {
    if (!local) return;
    setPending(true);
    setError(null);
    try {
      await store.moveIn(local.snapshot);
      await source.clear();
      setLocal(null);
      toast.show({ message: `Moved ${what} into your account.` });
      if (place === 'welcome') navigate('/', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }

  function notNow() {
    try {
      if (user) window.localStorage.setItem(dismissKey(user.id), '1');
    } catch {
      // Storage blocked: it hides until the page reloads.
    }
    setDismissed(true);
  }

  return (
    <Notice tone="info" title="This browser has data from before you logged in">
      <p>
        {what}{' '}
        {local.counts.entries + local.counts.accounts + local.counts.repeats === 1 ? 'is' : 'are'}{' '}
        saved only in this browser. Move it all into your account to see it on every device.
        Accounts and tags with the same names are matched, not copied twice.
      </p>
      {error ? <p className={styles.error}>{error}</p> : null}
      <div className={styles.actions}>
        <Button
          className={styles.button}
          loading={pending}
          loadingLabel="Moving…"
          onClick={() => void move()}
        >
          Move into my account
        </Button>
        {place === 'backup' ? null : (
          <Button variant="ghost" onClick={notNow} disabled={pending}>
            Not now
          </Button>
        )}
      </div>
    </Notice>
  );
}
