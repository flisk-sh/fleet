// Content negotiation for agents: a caller that asks for Markdown gets a Markdown answer, and the Vary header says so
// so no cache serves one body under the other's URL. Pure helpers, no Worker globals.

// One Accept entry: media type and its q (default 1; a malformed q counts as 0, as RFC 9110 says).
function parseAccept(accept) {
  return String(accept || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [type, ...params] = part.split(';').map((s) => s.trim());
      let q = 1;
      for (const p of params) {
        const m = /^q\s*=\s*([0-9.]+)$/i.exec(p);
        if (!m) {
          // A q parameter that does not parse makes the range unusable (RFC 9110), not q=1.
          if (/^q\s*=/i.test(p)) q = 0;
          continue;
        }
        const n = Number(m[1]);
        q = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
      }
      return { type: type.toLowerCase(), q };
    });
}

// The best q for one requested media type, or -1 when the header does not mention it at all.
function qOf(entries, type) {
  return entries.filter((e) => e.type === type).reduce((max, e) => Math.max(max, e.q), -1);
}

// True when the caller prefers Markdown over HTML: text/markdown with q > 0, and text/html either absent or no
// higher than Markdown. A browser (text/html, ...) keeps getting HTML; an agent (text/markdown) gets Markdown.
export function wantsMarkdown(accept) {
  const entries = parseAccept(accept);
  const markdown = qOf(entries, 'text/markdown');
  if (!(markdown > 0)) return false;
  // A bare wildcard is a preference for HTML only when it outranks Markdown; with no explicit or wildcard HTML, HTML is absent.
  const html = Math.max(qOf(entries, 'text/html'), qOf(entries, 'text/*'), qOf(entries, '*/*'));
  return html <= markdown;
}

// Vary value with Accept merged in: keeps every existing token (Accept-Language, Cookie, ...) and adds Accept once.
export function acceptVary(vary) {
  const tokens = String(vary || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.includes('*')) return '*';
  const out = [];
  const seen = new Set();
  for (const token of tokens) {
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(token);
  }
  if (!seen.has('accept')) out.push('Accept');
  return out.join(', ');
}

// A Markdown 404 for agents: names the path that was asked for and points at the human and machine maps of the site.
export function markdownNotFound(pathname, site = 'https://fleet.flisk.si') {
  const path = String(pathname || '/');
  return `# 404: page not found

\`${path}\` is not a page on fleet. The site is at ${site}.

- [Docs](${site}/docs): the HTTP and MCP API
- [llms.txt](${site}/llms.txt): a short map of the site for agents
- [Sitemap](${site}/sitemap.xml): every public page
- [OpenAPI](${site}/openapi.json): the API as a machine-readable document
- [Home](${site}/)
`;
}
