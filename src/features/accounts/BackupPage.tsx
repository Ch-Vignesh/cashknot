import { useState, type ChangeEvent } from 'react';
import { Link } from 'react-router';
import { useData } from '../../data/dataContext';
import { parseBackup, toBackupJson, toCsv, toExcel, type ParsedBackup } from '../../data/backup';
import { sampleSnapshot } from '../../data/sampleSnapshot';
import { Button } from '../../ui/Button';
import { Notice } from '../../ui/Notice';
import { LocalDataOffer } from '../move-local/LocalDataOffer';
import { SettingsHeader } from './parts';
import styles from './settings.module.css';

function download(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BackupPage() {
  const { store, state, today } = useData();
  const [imported, setImported] = useState<Extract<ParsedBackup, { ok: true }> | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const { settings } = state.data;
  const live = state.data.entries.filter((e) => e.deletedAt === null).length;
  const inBrowser = store.backendKind !== 'account';
  const entriesText = `${live} ${live === 1 ? 'entry' : 'entries'}`;

  async function exportJson() {
    download(`cashknot-backup-${today}.json`, toBackupJson(state.data), 'application/json');
    await store.updateSettings({ lastBackupAt: new Date().toISOString() });
    setMessage('Backup downloaded. Keep it somewhere safe, like your cloud drive.');
  }

  function exportCsv() {
    download(`cashknot-entries-${today}.csv`, toCsv(state.data), 'text/csv;charset=utf-8');
    setMessage('Entries downloaded as CSV. It opens in Excel or Google Sheets.');
  }

  function exportExcel() {
    download(
      `cashknot-${today}.xlsx`,
      toExcel(state.data) as Uint8Array<ArrayBuffer>,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    setMessage('Downloaded for Excel: every entry, and a summary of each month.');
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    setMessage(null);
    if (!file) return;
    const parsed = parseBackup(await file.text());
    if (parsed.ok) {
      setImported(parsed);
      setImportError(null);
    } else {
      setImported(null);
      setImportError(parsed.error);
    }
  }

  async function applyImport(mode: 'replace' | 'merge') {
    if (!imported) return;
    if (mode === 'replace' && !window.confirm('Replace everything in CashKnot with this backup?'))
      return;
    await store.importSnapshot(imported.snapshot, mode);
    setImported(null);
    setMessage(
      mode === 'replace'
        ? 'Backup restored.'
        : 'Backup merged: new items added, matching ones updated.',
    );
  }

  return (
    <div className={styles.page}>
      <SettingsHeader title="Backup and data" back="/accounts" backLabel="Back to Accounts">
        Download a full copy of your data, or a spreadsheet of your entries.
      </SettingsHeader>

      {message ? <Notice tone="success" title={message} /> : null}
      <LocalDataOffer place="backup" />

      <section className={styles.card} aria-labelledby="where-heading">
        <h2 id="where-heading" className={styles.softTitle}>
          Where your data is
        </h2>
        <p>
          {inBrowser
            ? `In this browser only (${entriesText}). Back up now and then; once login is switched on, you can move it into your account.`
            : `In your account (${entriesText}), the same on every device you log in on.`}
        </p>
        {inBrowser ? (
          <p className={styles.mutedSmall}>
            {state.persisted === true
              ? 'Your browser has agreed to keep this data, even when space runs low.'
              : 'Your browser may clear this data if it runs low on space or the site isn’t used for a while. Installing CashKnot to your home screen helps.'}
          </p>
        ) : null}
        {state.persisted === true || !inBrowser ? null : (
          <Button variant="secondary" onClick={() => void store.requestPersistence()}>
            Ask the browser to keep my data
          </Button>
        )}
        <p className={styles.mutedSmall}>
          Last backup:{' '}
          {settings.lastBackupAt
            ? new Date(settings.lastBackupAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })
            : 'never'}
        </p>
      </section>

      <section className={styles.card} aria-labelledby="export-heading">
        <h2 id="export-heading" className={styles.softTitle}>
          Export
        </h2>
        <div className={styles.actions}>
          <Button className={styles.compactPrimary} onClick={() => void exportJson()}>
            Full backup (JSON)
          </Button>
          <Button variant="secondary" onClick={exportExcel}>
            Excel (.xlsx)
          </Button>
          <Button variant="secondary" onClick={exportCsv}>
            Entries (CSV)
          </Button>
        </div>
      </section>

      <section className={styles.card} aria-labelledby="notes-heading">
        <h2 id="notes-heading" className={styles.softTitle}>
          Import from your notes
        </h2>
        <p className={styles.mutedSmall}>
          Kept your spending in notes, like “195 - eggs - D”? Paste them in, check what was read,
          and import months at once.
        </p>
        <Link to="/accounts/import-notes" className={styles.linkButton}>
          Import from notes
        </Link>
      </section>

      <section className={styles.card} aria-labelledby="import-heading">
        <h2 id="import-heading" className={styles.softTitle}>
          Import a backup
        </h2>
        <label className={styles.label} htmlFor="backup-file">
          Choose a CashKnot JSON backup
        </label>
        <input
          id="backup-file"
          type="file"
          accept="application/json,.json"
          onChange={(e) => void onFile(e)}
        />
        {importError ? <Notice tone="error" title={importError} /> : null}
        {imported ? (
          <>
            <Notice tone="info" title="This backup contains">
              <p>
                {imported.counts.entries} entries, {imported.counts.accounts} accounts,{' '}
                {imported.counts.tags} tags and {imported.counts.repeatRules} repeating entries
                {imported.exportedAt
                  ? `, saved on ${new Date(imported.exportedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}`
                  : ''}
                .
              </p>
            </Notice>
            <div className={styles.actions}>
              <Button variant="secondary" onClick={() => void applyImport('merge')}>
                Merge with mine
              </Button>
              <Button className={styles.compactPrimary} onClick={() => void applyImport('replace')}>
                Replace mine
              </Button>
            </div>
          </>
        ) : null}
      </section>

      <section className={styles.card} aria-labelledby="sample-heading">
        <h2 id="sample-heading" className={styles.softTitle}>
          Try it out
        </h2>
        <p className={styles.mutedSmall}>
          Load the sample month from the design (November 2026) to see every screen filled in. It
          replaces what’s here now.
        </p>
        <div className={styles.actions}>
          <Button
            variant="secondary"
            onClick={() => {
              if (window.confirm('Replace your data with the sample data?')) {
                void store.importSnapshot(sampleSnapshot(), 'replace');
                setMessage('Sample data loaded.');
              }
            }}
          >
            Load sample data
          </Button>
          <Button
            variant="secondary"
            className={styles.danger}
            onClick={() => {
              if (
                window.confirm(
                  'Delete all entries, accounts and repeats? This can’t be undone. Export a backup first if you might want them.',
                )
              ) {
                void store.deleteAll();
                setMessage('All data deleted.');
              }
            }}
          >
            Delete all data
          </Button>
        </div>
      </section>
    </div>
  );
}
