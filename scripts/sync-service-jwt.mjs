// This file is an exact copy from worker/src in flisk-sh/connectors (its ADR 0127 and 0129). Never edit them here.
//   bun scripts/sync-service-jwt.mjs           takes the current version
//   bun scripts/sync-service-jwt.mjs --check   fails when the copy differs (CI)
import { readFileSync, writeFileSync } from 'node:fs';

const FILES = ['service-jwt.js'];
const SOURCE = 'https://raw.githubusercontent.com/flisk-sh/connectors/main/worker/src/';
const check = process.argv.includes('--check');

for (const file of FILES) {
  const copy = new URL(`../src/${file}`, import.meta.url);
  // GitHub sometimes answers 503 for a moment: three tries before the check fails
  let res;
  for (let left = 2; ; left--) {
    res = await fetch(SOURCE + file, { signal: AbortSignal.timeout(20_000) }).catch((e) => { if (!left) throw e; });
    if (res?.ok) break;
    if (!left || (res && res.status < 500)) throw new Error(`flisk-sh/connectors answered ${res.status} for ${file}`);
    await new Promise((r) => setTimeout(r, 3_000));
  }
  const source = await res.text();
  if (!check) {
    writeFileSync(copy, source);
    console.log(`src/${file} is up to date`);
  } else if (readFileSync(copy, 'utf8') !== source) {
    console.error(`src/${file} differs from flisk-sh/connectors. Run: bun scripts/sync-service-jwt.mjs`);
    process.exitCode = 1;
  } else {
    console.log(`src/${file} matches flisk-sh/connectors`);
  }
}
