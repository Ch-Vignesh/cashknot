import { describe, expect, it } from 'vitest';
import { loaderScript } from './loader';

describe('loaderScript', () => {
  it('fetches the widget from the site it was copied from, and runs it', () => {
    const script = loaderScript('https://ch-vignesh.github.io/cashknot');
    expect(script).toContain('const SITE = "https://ch-vignesh.github.io/cashknot/";');
    expect(script).toContain('SITE + "widget/cashknot-widget.js"');
    expect(script).toContain('code.includes("CASHKNOT_WIDGET")');
    expect(script).toContain('importModule("cashknot/widget").run({ siteUrl: SITE })');
  });
});
