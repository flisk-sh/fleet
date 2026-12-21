// These files are exact copies from worker/src in flisk-sh/connectors (its ADR 0127 and 0129). Never edit them here.
//   bun scripts/sync-service-token.mjs           takes the current versions
//   bun scripts/sync-service-token.mjs --check   fails when a copy differs (CI)
import { readFileSync, writeFileSync } from 'node:fs';

const FILES = ['service-jwt.js', 'service-token.js'];
const SOURCE = 'https://raw.githubusercontent.com/flisk-sh/connectors/main/worker/src/';
const check = process.argv.includes('--check');

for (const file of FILES) {
  const copy = new URL(`../src/${file}`, import.meta.url);
  const res = await fetch(SOURCE + file, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`flisk-sh/connectors answered ${res.status} for ${file}`);
  const source = await res.text();
  if (!check) {
    writeFileSync(copy, source);
    console.log(`src/${file} is up to date`);
  } else if (readFileSync(copy, 'utf8') !== source) {
    console.error(`src/${file} differs from flisk-sh/connectors. Run: bun scripts/sync-service-token.mjs`);
    process.exitCode = 1;
  } else {
    console.log(`src/${file} matches flisk-sh/connectors`);
  }
}
