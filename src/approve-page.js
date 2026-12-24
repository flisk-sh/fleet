// gel:no-site-chrome a consent screen runs no scripts
// The one page where a person lets an agent in (docs/adr/agent-access.md). It stands alone on purpose: no script, no shared bar.
import { esc } from './page.js';

const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>
:root{color-scheme:light dark;--bg:#f6f8f6;--card:#fff;--ink:#04120a;--mute:#46544b;--line:#dbe2dd;--go:#22c55e;--warn:#fff4d6;--warnink:#5c3d00}
@media(prefers-color-scheme:dark){:root{--bg:#07150d;--card:#0f2117;--ink:#eef5f0;--mute:#a9b8af;--line:#24392d;--warn:#3a2c07;--warnink:#ffe9a8}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:400 17px/1.5 system-ui,-apple-system,'Segoe UI',Arial,sans-serif;padding:24px 16px}
main{max-width:520px;margin:4vh auto;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:28px}
h1{font-size:26px;line-height:1.25;margin:0 0 12px;font-weight:600}p{margin:0 0 14px}.m{color:var(--mute);font-size:15px}
dl{display:grid;grid-template-columns:auto 1fr;gap:8px 18px;margin:18px 0;padding:16px 0;border:solid var(--line);border-width:1px 0}dt{color:var(--mute)}dd{margin:0;font-weight:600}
label{display:grid;gap:4px;font-size:15px;color:var(--mute)}select{font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;min-height:46px;padding:0 10px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:0 0 18px}.warn{background:var(--warn);color:var(--warnink);border-radius:8px;padding:12px 14px}
button,.b{font:inherit;font-weight:600;line-height:1;min-height:50px;padding:0 22px;border-radius:8px;border:1px solid var(--line);background:none;color:var(--ink);cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
.go{background:var(--go);border-color:var(--go);color:#04120a}.row{display:flex;gap:12px;flex-wrap:wrap}code{font:600 1.1em ui-monospace,Menlo,monospace}:focus-visible{outline:3px solid #0b5bd3;outline-offset:2px}
</style></head><body><main>${body}</main></body></html>`;

const options = (list, now, text) => list.map((v) => `<option value="${v}"${v === now ? ' selected' : ''}>${text(v)}</option>`).join('');
const pick = (max, asked) => [...new Set([1, 2, 3, 5, 7, 14, 30, asked])].filter((v) => v <= max).sort((a, b) => a - b);

export function approvePage({ link, r, login, wrongPerson, accounts, limits }) {
  if (!link) return page('Link ended', '<h1>This link has ended</h1><p>A link works only once, for 24 hours when it was made for one person and for 10 minutes when it was not. Ask the agent for a new one.</p>');
  if (wrongPerson) return page('For somebody else', `<h1>This link is for ${esc(link.only)}</h1><p>You are signed in as ${esc(login)}. Nothing was changed.</p>`);
  const asked = `<p class="m">Asked ${esc(new Date(link.at).toISOString().slice(0, 16).replace('T', ' '))} UTC${link.from ? ` from ${esc(link.from)}` : ''}. The agent calls itself <b>${esc(link.name)}</b>, and nobody checked that.</p>`;
  if (!accounts.length) return page('Connect an account first', `<h1>Connect E2B first</h1><p>This agent needs a computer, and a computer runs on an account of yours. Connect E2B once, then open this link again.</p>${asked}<a class="b go" href="/console?section=providers">Connect E2B</a>`);
  const who = accounts.join(' or ');
  return page('Let an agent start computers?', `<h1>Let a program spend on your ${esc(who)} account?</h1>
<p>It can start small computers there and run anything on them. It never sees your ${esc(who)} key.</p>${asked}
<dl><dt>Code</dt><dd><code>${esc(link.code)}</code></dd><dt>Computers</dt><dd>${limits.open} at once, ${limits.lifeMin} minutes each</dd><dt>Pays</dt><dd>${esc(login)}, on ${esc(who)}</dd></dl>
<form method="post" action="/console/link"><input type="hidden" name="r" value="${esc(r)}">
<div class="two"><label>At most, a day<select name="usd_per_day">${options(pick(limits.maxUsdDay, link.usdDay), link.usdDay, (v) => `$${v}`)}</select></label><label>For<select name="days">${options(pick(limits.maxDays, link.days), link.days, (v) => `${v} day${v === 1 ? '' : 's'}`)}</select></label></div>
<p class="warn">Approve only if you started this agent yourself${link.only ? '' : ', just now,'} and it shows the same code.</p>
<div class="row"><button class="go" name="decision" value="approve">Approve</button><button name="decision" value="deny">Deny</button></div></form>
<p class="m" style="margin:18px 0 0">The amount is Fleet's estimate from list prices, not a bill. You can end this at any time in the Console, under Keys.</p>`);
}

export function decidedPage({ error, done, name }) {
  if (error) return page('Not done', `<h1>Nothing was allowed</h1><p>${esc(error)}</p><a class="b" href="/console?section=keys">Open the Console</a>`);
  if (done === 'ended') return page('Ended', `<h1>This access has ended</h1><p>${esc(name)} can start nothing.</p>`);
  return done === 'approved'
    ? page('Approved', `<h1>Done. ${esc(name)} goes on by itself</h1><p>You can close this page. There is nothing to copy.</p><a class="b" href="/console?section=keys">See or end its access</a>`)
    : page('Denied', `<h1>Denied</h1><p>${esc(name)} got nothing.</p>`);
}
