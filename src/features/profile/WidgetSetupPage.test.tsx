import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithAuth } from '../../test/auth';
import { WidgetSetupPage } from './WidgetSetupPage';

describe('iPhone widget setup', () => {
  it('copies the loader script for this site', async () => {
    // user-event provides the clipboard in tests.
    const user = userEvent.setup();
    renderWithAuth([{ path: '/', element: <WidgetSetupPage /> }]);
    await user.click(await screen.findByRole('button', { name: 'Copy script' }));
    expect(await screen.findByText('Copied. Now open Scriptable.')).toBeInTheDocument();
    const copied = await navigator.clipboard.readText();
    expect(copied).toContain(`const SITE = "${window.location.origin}/";`);
    expect(copied).toContain('widget/cashknot-widget.js');
    expect(screen.getByRole('link', { name: 'Open it in the App Store' })).toHaveAttribute(
      'href',
      'https://apps.apple.com/app/scriptable/id1405459188',
    );
  });
});
