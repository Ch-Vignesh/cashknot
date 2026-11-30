import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { Page } from '../ui/Page';
import { Panel } from '../ui/Panel';

export function NotFoundPage() {
  return (
    <Page title="Page not found">
      <Panel>
        <p>
          There's nothing at this address. <Link to="/">Go to Home</Link>
        </p>
      </Panel>
    </Page>
  );
}

/** Shown when a screen fails to render, for example if IndexedDB is unavailable. */
export function RouteErrorPage() {
  const error = useRouteError();
  const detail = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : null;

  return (
    <main style={{ padding: 'var(--space-6)' }}>
      <Page title="Something went wrong">
        <Panel>
          <p>Your data is saved in your CashKnot account. Try reloading the page.</p>
          {detail ? <p style={{ color: 'var(--muted)' }}>{detail}</p> : null}
        </Panel>
      </Page>
    </main>
  );
}
