/**
 * The small script people paste into Scriptable once. It downloads the
 * widget (dist/widget/cashknot-widget.js) from their CashKnot site, keeps a
 * copy so it also works offline, refreshes that copy every few hours, and
 * runs it. So widget fixes arrive with every website update.
 */
export function loaderScript(siteUrl: string): string {
  const site = siteUrl.endsWith('/') ? siteUrl : `${siteUrl}/`;
  return `// CashKnot widget for Scriptable.
// Paste this into a new script named "CashKnot", run it once to sign in,
// then add a Scriptable widget and pick CashKnot.
const SITE = ${JSON.stringify(site)};
const fm = FileManager.local();
const dir = fm.joinPath(fm.documentsDirectory(), "cashknot");
const file = fm.joinPath(dir, "widget.js");
const stamp = fm.joinPath(dir, "fetched-at.txt");
if (!fm.fileExists(dir)) fm.createDirectory(dir, true);
const age = fm.fileExists(stamp) ? Date.now() - Number(fm.readString(stamp)) : Infinity;
if (!fm.fileExists(file) || age > 6 * 60 * 60 * 1000 || config.runsInApp) {
  try {
    const req = new Request(SITE + "widget/cashknot-widget.js");
    req.timeoutInterval = 10;
    const code = await req.loadString();
    if (req.response.statusCode === 200 && code.includes("CASHKNOT_WIDGET")) {
      fm.writeString(file, code);
      fm.writeString(stamp, String(Date.now()));
    }
  } catch (e) {
    // Offline: use the copy from last time.
  }
}
if (fm.fileExists(file)) {
  await importModule("cashknot/widget").run({ siteUrl: SITE });
} else {
  const w = new ListWidget();
  w.addText("CashKnot: connect to the internet once to finish setting up.");
  if (config.runsInWidget) Script.setWidget(w);
  else await w.presentMedium();
  Script.complete();
}
`;
}
