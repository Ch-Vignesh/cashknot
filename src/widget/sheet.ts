/**
 * The screens Scriptable shows when the widget is tapped, as HTML for its
 * WebView: the quick-add form (design E2) and the one-time sign-in. They talk
 * to the widget script through Scriptable's bridge: the script calls
 * `cashknotWait(completion)` and the page calls that completion with a JSON
 * message (save, open the website, sign in); the script answers with
 * `cashknotResult(...)`. No network from the page itself.
 */

export interface SheetTag {
  id: string;
  name: string;
  color: string;
}

export interface SheetRow {
  letter: string;
  title: string;
  sub: string;
  amount: string;
  color: string;
  waiting: boolean;
}

export interface SheetModel {
  tags: SheetTag[];
  /** Used when no tag is picked. */
  unknownTagId: string;
  accounts: Array<{ id: string; name: string }>;
  defaultAccountId: string;
  today: string;
  yesterday: string;
  offline: boolean;
  todayRows: SheetRow[];
}

/** What the page sends to the script. */
export type SheetMessage =
  | {
      type: 'save';
      kind: 'spent' | 'received' | 'transfer';
      amountPaise: number;
      title: string;
      date: string;
      tagId: string;
      receivedType: string;
      accountId: string;
      toAccountId: string;
    }
  | { type: 'open' }
  | { type: 'signIn'; email: string; password: string };

const MONEY_IN: Array<[string, string]> = [
  ['cashback', 'Cashback'],
  ['refund', 'Refund'],
  ['salary', 'Salary'],
  ['interest', 'Interest'],
  ['family', 'From family or friends'],
  ['income', 'Other income'],
];

/** JSON safe inside a <script> tag. */
const embed = (value: unknown) =>
  JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/[\u2028\u2029]/g, '');

const FONTS =
  '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700..800&family=Figtree:wght@400;600;700&display=swap" rel="stylesheet">';

const BASE_CSS = `
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:#F3F4FA;color:#17163A;font-family:'Figtree',-apple-system,system-ui,sans-serif;font-size:15px;line-height:1.4}
main{max-width:520px;margin:0 auto;padding:16px 20px 32px;display:flex;flex-direction:column;gap:16px}
h1,h2,.display{font-family:'Bricolage Grotesque','Figtree',-apple-system,sans-serif}
h1{margin:0;font-size:22px;font-weight:800}
h2{margin:0;font-size:18px;font-weight:700}
label,.label{font-size:13px;font-weight:600;color:#5B5A7A}
input,select{font:inherit;color:#17163A}
button{font:inherit;cursor:pointer}
.field{display:flex;flex-direction:column;gap:6px}
.input{height:54px;border-radius:16px;border:1.5px solid #D9D8E8;background:#FFF;padding:0 14px;font-size:17px;width:100%}
.input:focus{outline:2px solid #3D2BE8;outline-offset:1px;border-color:#3D2BE8}
.primary{height:54px;border:0;border-radius:16px;background:#3D2BE8;color:#FFF;font-family:'Bricolage Grotesque','Figtree',sans-serif;font-size:18px;font-weight:700}
.primary:disabled{opacity:.6}
.secondary{height:52px;border-radius:16px;border:1.5px solid #3D2BE8;background:transparent;color:#3D2BE8;font-weight:700;display:flex;align-items:center;justify-content:center;gap:6px}
.note{margin:0;font-size:14px;color:#5B5A7A;min-height:20px}
.note.ok{color:#0B7A5A;font-weight:600}
.note.bad{color:#C0254A;font-weight:600}
`;

export function sheetHtml(model: SheetModel): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Add to CashKnot</title>${FONTS}<style>${BASE_CSS}
.top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.link{min-height:44px;border:0;background:transparent;color:#3D2BE8;font-weight:700;display:flex;align-items:center;gap:4px;padding:0}
.banner{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:16px;background:#FFF3D1;font-size:14px}
.seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:4px;border-radius:18px;background:#E7E6F2}
.seg button{height:40px;border:0;border-radius:14px;background:transparent;color:#17163A;font-weight:700}
.seg button[aria-pressed="true"]{background:#3D2BE8;color:#FFF}
.pair{display:grid;grid-template-columns:132px minmax(0,1fr);gap:12px}
.amount{height:54px;border-radius:16px;border:1.5px solid #3D2BE8;background:#FFF;display:flex;align-items:center;padding:0 12px;gap:2px}
.amount span{font-family:'Bricolage Grotesque','Figtree',sans-serif;font-size:22px;font-weight:800}
.amount input{width:100%;min-width:0;border:0;background:transparent;padding:0;font-family:'Bricolage Grotesque','Figtree',sans-serif;font-size:26px;font-weight:800}
.amount input:focus{outline:none}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{min-height:40px;padding:0 14px 0 11px;border-radius:20px;border:1.5px solid #D9D8E8;background:#FFF;color:#17163A;font-size:14px;font-weight:600;display:flex;align-items:center;gap:7px}
.chip i{width:10px;height:10px;border-radius:5px;display:block}
.chip[aria-pressed="true"]{background:#17163A;border-color:#17163A;color:#FFF}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.spacer{flex:1 1 auto}
details{border-radius:16px;background:#FFF;padding:0 14px}
summary{min-height:48px;display:flex;align-items:center;justify-content:space-between;font-weight:600;cursor:pointer;list-style:none}
summary::-webkit-details-marker{display:none}
details[open] summary{border-bottom:1px solid #E3E3EF}
details .field{padding:12px 0 14px}
details select{height:48px;border-radius:14px;border:1.5px solid #D9D8E8;background:#FFF;padding:0 10px}
.list{display:flex;flex-direction:column}
.item{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid #E3E3EF}
.tile{width:40px;height:40px;border-radius:13px;display:flex;align-items:center;justify-content:center;font-family:'Bricolage Grotesque','Figtree',sans-serif;font-weight:700;font-size:17px;flex:none;color:#17163A}
.item p{margin:0}
.grow{flex:1 1 auto;min-width:0}
.t{font-weight:600;font-size:16px}
.s{font-size:13px;color:#5B5A7A}
.end{display:flex;flex-direction:column;align-items:flex-end;gap:2px}
.amt{font-weight:700;font-size:16px;font-variant-numeric:tabular-nums}
.st{font-size:12px;color:#0B7A5A}
.st.wait{color:#4A4870}
.pill{display:inline-flex;align-items:center;padding:4px 10px;border-radius:999px;background:#FFF3D1;font-size:12px;font-weight:700}
</style></head><body><main>
<div class="top"><h1>New entry</h1><button type="button" class="link" id="open">Open CashKnot <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg></button></div>
<div class="banner" id="offline" role="status" hidden><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none;margin-top:1px"><path d="M3 3l18 18"/><path d="M8.5 8.5A5 5 0 0 0 7 18h10"/><path d="M12 6a6 6 0 0 1 5.6 3.9A4 4 0 0 1 20.5 16"/></svg><span><strong>You’re offline.</strong> New entries are kept on this phone and upload by themselves when you’re back online.</span></div>
<div class="seg" role="group" aria-label="Type of entry">
<button type="button" data-kind="spent" aria-pressed="true">Spent</button>
<button type="button" data-kind="received" aria-pressed="false">Received</button>
<button type="button" data-kind="transfer" aria-pressed="false">Transfer</button>
</div>
<div class="pair">
<div class="field"><label for="amount">Amount</label><div class="amount"><span aria-hidden="true" id="rupee">₹</span><input id="amount" type="text" inputmode="decimal" placeholder="0" autocomplete="off"></div></div>
<div class="field"><label for="title" id="titleLabel">What was it for?</label><input id="title" class="input" type="text" placeholder="Swiggy, petrol…" maxlength="120" autocomplete="off"></div>
</div>
<div class="field"><span class="label" id="chipsLabel">Tag</span><div class="chips" id="chips" role="group" aria-labelledby="chipsLabel"></div></div>
<div class="row" role="group" aria-label="When">
<button type="button" class="chip" data-day="today" aria-pressed="true">Today</button>
<button type="button" class="chip" data-day="yesterday" aria-pressed="false">Yesterday</button>
</div>
<details id="more"><summary><span>More details</span><span class="s" id="moreSummary"></span></summary>
<div class="field"><label for="account" id="accountLabel">Paid from</label><select id="account"></select></div>
</details>
<button type="button" class="primary" id="save">Save expense</button>
<p class="note" id="note" role="status"></p>
<section aria-labelledby="todayTitle" style="display:flex;flex-direction:column;gap:4px">
<div class="row"><h2 id="todayTitle">Today</h2><span class="spacer"></span><span class="pill" id="waiting" hidden></span></div>
<div class="list" id="list"></div>
</section>
</main>
<script>
(() => {
const M = ${embed(model)};
const MONEY_IN = ${embed(MONEY_IN)};
const $ = (id) => document.getElementById(id);
const state = { kind: 'spent', tag: null, received: 'cashback', to: null, day: 'today', account: M.defaultAccountId };
let waitingDone = null; const outbox = [];
window.cashknotWait = (done) => { if (outbox.length) done(outbox.shift()); else waitingDone = done; };
function send(msg) { const text = JSON.stringify(msg); if (waitingDone) { const d = waitingDone; waitingDone = null; d(text); } else outbox.push(text); }

function chip(label, color, pressed, onClick) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'chip';
  b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
  if (color) { const i = document.createElement('i'); i.style.background = color; i.setAttribute('aria-hidden', 'true'); b.appendChild(i); }
  b.appendChild(document.createTextNode(label)); b.addEventListener('click', onClick); return b;
}
function render() {
  document.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.kind === state.kind ? 'true' : 'false'));
  document.querySelectorAll('[data-day]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.day === state.day ? 'true' : 'false'));
  $('rupee').textContent = state.kind === 'received' ? '+₹' : '₹';
  $('titleLabel').textContent = state.kind === 'transfer' ? 'Note (optional)' : 'What was it for?';
  $('chipsLabel').textContent = state.kind === 'spent' ? 'Tag' : state.kind === 'received' ? 'Kind of money in' : 'Moved to';
  $('accountLabel').textContent = state.kind === 'spent' ? 'Paid from' : state.kind === 'received' ? 'Received in' : 'From';
  $('save').textContent = state.kind === 'spent' ? 'Save expense' : state.kind === 'received' ? 'Save money in' : 'Save transfer';
  const chips = $('chips'); chips.textContent = '';
  if (state.kind === 'spent') M.tags.forEach((t) => chips.appendChild(chip(t.name, t.color, state.tag === t.id, () => { state.tag = state.tag === t.id ? null : t.id; render(); })));
  else if (state.kind === 'received') MONEY_IN.forEach(([id, name]) => chips.appendChild(chip(name, '#0B7A5A', state.received === id, () => { state.received = id; render(); })));
  else M.accounts.filter((a) => a.id !== state.account).forEach((a) => chips.appendChild(chip('To ' + a.name, null, state.to === a.id, () => { state.to = a.id; render(); })));
  const account = M.accounts.find((a) => a.id === state.account);
  $('moreSummary').textContent = account ? (state.kind === 'received' ? 'Into ' : 'From ') + account.name : 'Pick an account';
  $('account').value = state.account;
}
function rows(list) {
  const box = $('list'); box.textContent = '';
  if (!list.length) { const p = document.createElement('p'); p.className = 's'; p.textContent = 'Nothing yet today.'; box.appendChild(p); }
  list.forEach((r) => {
    const item = document.createElement('div'); item.className = 'item';
    item.innerHTML = '<span class="tile" aria-hidden="true"></span><div class="grow"><p class="t"></p><p class="s"></p></div><div class="end"><span class="amt"></span><span class="st"></span></div>';
    item.querySelector('.tile').style.background = r.color; item.querySelector('.tile').textContent = r.letter;
    item.querySelector('.t').textContent = r.title; item.querySelector('.s').textContent = r.sub;
    item.querySelector('.amt').textContent = r.amount;
    const st = item.querySelector('.st'); st.textContent = r.waiting ? 'Waiting to sync' : 'Synced'; if (r.waiting) st.classList.add('wait');
    box.appendChild(item);
  });
  const n = list.filter((r) => r.waiting).length; const pill = $('waiting');
  pill.hidden = n === 0; pill.textContent = n + ' waiting to sync';
}
function paise(text) {
  const t = String(text).replace(/[,\\s₹]/g, '');
  if (!/^\\d+(\\.\\d{1,2})?$/.test(t)) return null;
  const [r, f = ''] = t.split('.'); const p = Number(r) * 100 + Number((f + '00').slice(0, 2));
  return p > 0 && p < 1e11 ? p : null;
}
function note(text, tone) { const n = $('note'); n.textContent = text; n.className = 'note' + (tone ? ' ' + tone : ''); }

M.accounts.forEach((a) => { const o = document.createElement('option'); o.value = a.id; o.textContent = a.name; $('account').appendChild(o); });
$('account').addEventListener('change', (e) => { state.account = e.target.value; if (state.to === state.account) state.to = null; render(); });
document.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => { state.kind = b.dataset.kind; note(''); render(); }));
document.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => { state.day = b.dataset.day; render(); }));
$('open').addEventListener('click', () => send({ type: 'open' }));
$('save').addEventListener('click', () => {
  const amountPaise = paise($('amount').value);
  if (!amountPaise) { note('Enter an amount like 340 or 340.50.', 'bad'); $('amount').focus(); return; }
  if (!state.account) { note('Pick an account under More details.', 'bad'); $('more').open = true; return; }
  if (state.kind === 'transfer' && !state.to) { note('Pick where the money moved to.', 'bad'); return; }
  $('save').disabled = true; note('Saving…');
  send({ type: 'save', kind: state.kind, amountPaise, title: $('title').value.trim(), date: state.day === 'today' ? M.today : M.yesterday,
    tagId: state.tag || M.unknownTagId, receivedType: state.received, accountId: state.account, toAccountId: state.to || '' });
});
window.cashknotResult = (r) => {
  $('save').disabled = false;
  if (!r.ok) { note(r.message, 'bad'); return; }
  note(r.synced ? 'Saved. The widget and website show it in a moment.' : 'Saved on this phone. It syncs when you’re back online.', 'ok');
  $('offline').hidden = r.synced;
  $('amount').value = ''; $('title').value = ''; state.tag = null; render(); rows(r.todayRows);
};
$('offline').hidden = !M.offline;
render(); rows(M.todayRows);
})();
</script></body></html>`;
}

export function signInHtml(): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Sign in to CashKnot</title>${FONTS}<style>${BASE_CSS}
.brand{display:flex;align-items:center;gap:10px}
.mark{width:40px;height:40px;border-radius:13px;background:#3D2BE8;color:#FFF;display:flex;align-items:center;justify-content:center;font-family:'Bricolage Grotesque',sans-serif;font-size:22px;font-weight:800}
</style></head><body><main>
<div class="brand"><span class="mark" aria-hidden="true">₹</span><h1>CashKnot widget</h1></div>
<p style="margin:0;color:#4A4870">Sign in once with your CashKnot account. Only a login token is kept, in this iPhone’s Keychain.</p>
<form id="form" novalidate style="display:flex;flex-direction:column;gap:14px">
<div class="field"><label for="email">Email</label><input id="email" class="input" type="email" autocomplete="username" inputmode="email" autocapitalize="off"></div>
<div class="field"><label for="password">Password</label><input id="password" class="input" type="password" autocomplete="current-password"></div>
<button class="primary" id="go" type="submit">Sign in</button>
<p class="note" id="note" role="status"></p>
</form>
</main>
<script>
(() => {
let waitingDone = null; const outbox = [];
window.cashknotWait = (done) => { if (outbox.length) done(outbox.shift()); else waitingDone = done; };
function send(msg) { const text = JSON.stringify(msg); if (waitingDone) { const d = waitingDone; waitingDone = null; d(text); } else outbox.push(text); }
const note = document.getElementById('note');
document.getElementById('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const email = document.getElementById('email').value.trim(); const password = document.getElementById('password').value;
  if (!email || !password) { note.textContent = 'Enter your email and password.'; note.className = 'note bad'; return; }
  document.getElementById('go').disabled = true; note.textContent = 'Signing in…'; note.className = 'note';
  send({ type: 'signIn', email, password });
});
window.cashknotResult = (r) => {
  document.getElementById('go').disabled = false;
  note.textContent = r.ok ? 'Signed in. Close this and add the widget to your Home Screen.' : r.message;
  note.className = 'note ' + (r.ok ? 'ok' : 'bad');
  if (r.ok) document.getElementById('password').value = '';
};
})();
</script></body></html>`;
}
