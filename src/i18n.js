// Languages for the public pages: English (the default), Dutch and Hindi.
// The home page and the page chrome (top bar, footer) are translated. The docs, pricing, demo, podlytics and the
// console stay English. The API, MCP tools and SKILL.md are never translated: agents read them.

export const LANGS = ['en', 'nl', 'hi'];

// The best language in an Accept-Language header: highest q wins, nl-NL and nl-BE count as nl, anything else is en.
// A header without a language of ours gives en, so a French or German browser keeps the English page.
export function fromAcceptLanguage(header) {
  let best = { lang: 'en', q: 0 };
  for (const part of String(header || '').split(',')) {
    const [tag, ...params] = part.trim().split(';');
    const primary = tag.trim().toLowerCase().split('-')[0];
    if (!LANGS.includes(primary)) continue;
    const qParam = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    const q = qParam === undefined ? 1 : Number(qParam.slice(2));
    if (Number.isFinite(q) && q > best.q) best = { lang: primary, q };
  }
  return best.lang;
}

// The language for /: ?lang= first, then the choice that every flisk.si site shares (flisk-sh/.github ADR 0017), then the
// browser's language. Only a click in the language menu writes the choice (LANG_JS in page.js), an address never does.
// A choice that Fleet has no page for is left alone. A browser can still send an older cookie of one site before the
// shared one, so the last one counts.
export function pickLang(request) {
  const q = new URL(request.url).searchParams.get('lang');
  if (LANGS.includes(q)) return q;
  const chosen = [...(request.headers.get('cookie') || '').matchAll(/(?:^|;\s*)flisk_lang=([a-z]{2})(?=;|$)/g)].pop()?.[1];
  if (LANGS.includes(chosen)) return chosen;
  // A choice from before the shared one. It is gone with the next click in the menu, or a year after it was made.
  const older = /(?:^|;\s*)fleet_lang=(en|nl)(?=;|$)/.exec(request.headers.get('cookie') || '')?.[1];
  if (older) return older;
  return fromAcceptLanguage(request.headers.get('accept-language'));
}
