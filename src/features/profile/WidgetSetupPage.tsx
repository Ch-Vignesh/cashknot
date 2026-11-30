import { useMemo, useState } from 'react';
import { loaderScript } from '../../widget/loader';
import { Button } from '../../ui/Button';
import { Notice } from '../../ui/Notice';
import { SettingsHeader } from '../accounts/parts';
import settings from '../accounts/settings.module.css';
import styles from './WidgetSetupPage.module.css';

const SCRIPTABLE_URL = 'https://apps.apple.com/app/scriptable/id1405459188';

/** The site's own address, so the widget downloads from wherever CashKnot is hosted. */
function siteUrl(): string {
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  return new URL(base, window.location.origin).toString();
}

/**
 * How to put CashKnot on the iPhone Home Screen and lock screen with the free
 * Scriptable app: copy one script, run it once, add the widget.
 */
export function WidgetSetupPage() {
  const script = useMemo(() => loaderScript(siteUrl()), []);
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(script);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  }

  return (
    <div className={settings.page}>
      <SettingsHeader
        title="iPhone widget"
        back="/profile"
        backLabel="Back to Profile and settings"
      >
        This month’s spending on your Home Screen and lock screen, and adding an entry in one tap,
        even offline. Free, with the Scriptable app.
      </SettingsHeader>

      <ol className={styles.steps}>
        <li className={settings.card}>
          <h2 className={settings.softTitle}>Install Scriptable</h2>
          <p className={settings.mutedSmall}>
            A free app that runs small scripts as widgets.{' '}
            <a href={SCRIPTABLE_URL} target="_blank" rel="noreferrer">
              Open it in the App Store
            </a>
            .
          </p>
        </li>

        <li className={settings.card}>
          <h2 className={settings.softTitle}>Copy the CashKnot script</h2>
          <p className={settings.mutedSmall}>
            Do this on your iPhone. The script fetches the widget from this site and keeps it up to
            date by itself, so you only copy it once.
          </p>
          <div className={settings.actions}>
            <Button className={settings.compactPrimary} onClick={() => void copy()}>
              Copy script
            </Button>
          </div>
          {copied === 'yes' ? <Notice tone="success" title="Copied. Now open Scriptable." /> : null}
          {copied === 'failed' ? (
            <Notice tone="info" title="Couldn’t copy automatically">
              <p>Open “Show the script”, select all of it and copy it.</p>
            </Notice>
          ) : null}
          <details className={styles.script}>
            <summary>Show the script</summary>
            <pre>{script}</pre>
          </details>
        </li>

        <li className={settings.card}>
          <h2 className={settings.softTitle}>Paste it into Scriptable</h2>
          <p className={settings.mutedSmall}>
            In Scriptable, tap <strong>+</strong>, paste, and tap the title at the top to name it{' '}
            <strong>CashKnot</strong>. Tap ▶ to run it once and sign in with your CashKnot email and
            password.
          </p>
        </li>

        <li className={settings.card}>
          <h2 className={settings.softTitle}>Add the widgets</h2>
          <ul className={styles.list}>
            <li>
              <strong>Home Screen:</strong> touch and hold an empty spot, tap <strong>Edit</strong>{' '}
              → <strong>Add Widget</strong> → Scriptable, pick a size (medium shows the most), then
              touch and hold the new widget → <strong>Edit Widget</strong> → Script:{' '}
              <strong>CashKnot</strong>.
            </li>
            <li>
              <strong>Lock screen:</strong> touch and hold the lock screen →{' '}
              <strong>Customize</strong> → Lock Screen → add the wide Scriptable widget and choose{' '}
              <strong>CashKnot</strong>.
            </li>
          </ul>
          <p className={settings.mutedSmall}>
            Tap the widget to add an entry. iOS refreshes widgets every 15 minutes or so; entries
            you add offline show straight away and sync when you’re back online.
          </p>
        </li>
      </ol>
    </div>
  );
}
