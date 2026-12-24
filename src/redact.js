// The usage log keeps the start of a command so a person can see what ran. A secret in a command must not be kept with it.
// This hides what looks like one. It cannot know every secret, so callers still send secrets in `env` or a file, never in a command.
const READ = 4096; // a command can be a megabyte; only its start is ever kept

const WORD = String.raw`[\w-]*(?:token|secret|passw(?:or)?d|passphrase|api[_-]?key|private[_-]?key|access[_-]?key|credentials?)[\w-]*`;
// A value: quoted, or up to the next space or shell sign. A value that is a variable ($NAME) says nothing, so it stays.
const VALUE = String.raw`(?:"(?!\$)[^"]*"?|'[^']*'?|(?![$"'])[^\s"';&|]+)`;
const RULES = [
  [new RegExp(String.raw`\b(${WORD}["']?\s*[=:]\s*)${VALUE}`, 'gi'), '$1'],
  [new RegExp(String.raw`(--${WORD}\s+)(?!-)${VALUE}`, 'gi'), '$1'],
  [/\b((?:bearer|basic)\s+)(?!\$)[^\s"']+/gi, '$1'],
  [/(:\/\/[^/\s:@"']*:)(?!\$)[^@\s"']+(?=@)/g, '$1'],
  [/(\s(?:-u|--user)\s+["']?[^\s:"']+:)(?!\$)[^\s"']+/g, '$1'],
  // The forms keys have at GitHub, OpenAI and Anthropic, Slack, AWS, GitLab, npm, Linear, Google and Ship, and a JWT.
  [/(?<![A-Za-z0-9])(?:gh[pousr]_|github_pat_|sk-|xox[abeprs]-|AKIA|glpat-|npm_(?!config)|lin_(?:api|oauth)_|AIza|ship_gh_|fleet_|fl[agd]_)[\w-]{12,}/g, ''],
  [/\beyJ[\w-]{8,}\.[\w-]+(?:\.[\w-]*)?/g, ''],
];
const HIDDEN = '<hidden>';

// Long text with capitals, small letters and digits and almost no slashes: base64 or a key. A path has more slashes, a commit id no capitals.
const LONG = /[A-Za-z0-9+/=_-]{32,}/g;
const looksRandom = (s) => /[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s) && s.split('/').length - 1 <= s.length / 24;

export function hideSecrets(text) {
  let out = String(text);
  if (out.length > READ) {
    let end = READ; // the last word may be half a secret
    while (end > 0 && !/\s/.test(out[end - 1])) end--;
    out = out.slice(0, end);
  }
  for (const [form, keep] of RULES) out = out.replace(form, `${keep}${HIDDEN}`);
  return out.replace(LONG, (s) => (looksRandom(s) ? HIDDEN : s));
}
