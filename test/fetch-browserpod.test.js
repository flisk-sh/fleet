// scripts/fetch-browserpod.sh runs inside every deploy. A 503 from GitHub that lasted seven seconds made fleet#307 red.
import { expect, test } from "bun:test";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/fetch-browserpod.sh", import.meta.url));

/** Runs the script with a stand-in curl, shasum and sleep. vendor/get.sh fails `failures` times before it works. */
function run(failures) {
  const dir = mkdtempSync(join(tmpdir(), "browserpod-")), bin = join(dir, "bin"), log = join(dir, "log");
  const tool = (name, body) => { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, name), 0o755); };
  try {
    mkdirSync(bin); mkdirSync(join(dir, "scripts"));
    copyFileSync(script, join(dir, "scripts", "fetch-browserpod.sh"));
    writeFileSync(log, "");
    writeFileSync(join(dir, "get.sh"), `echo get.sh >>"${log}"\n[ "$(grep -c '^get.sh' "${log}")" -gt ${failures} ] || exit 22\n`);
    tool("curl", `echo "curl $*" >>"${log}"\nwhile [ "$1" != -o ]; do shift; done\ncp "${dir}/get.sh" "$2"`);
    tool("shasum", "cat >/dev/null");
    tool("sleep", `echo "sleep $*" >>"${log}"`);
    const { exitCode } = Bun.spawnSync(["sh", join(dir, "scripts", "fetch-browserpod.sh")], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
    const lines = readFileSync(log, "utf8").split("\n").filter(Boolean);
    const of = (name) => lines.filter((l) => l.startsWith(name));
    return { exitCode, curls: of("curl "), gets: of("get.sh").length, sleeps: of("sleep "), last: existsSync(join(dir, "web/cfworker2browser/src/worker-entry.js")) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("every download is tried again for about a minute, whatever the error", () => {
  const { exitCode, curls, gets, sleeps, last } = run(0);
  expect({ exitCode, gets, sleeps, last }).toEqual({ exitCode: 0, gets: 1, sleeps: [], last: true });
  expect(curls.length).toBeGreaterThan(5);
  for (const line of curls) expect(line).toContain(" --retry 6 --retry-all-errors -o ");
});

test("the pinned get.sh is called again after a failure, and the rest still runs", () => {
  expect(run(2)).toMatchObject({ exitCode: 0, gets: 3, sleeps: ["sleep 15", "sleep 45"], last: true });
});

test("after the third failure the deploy stops", () => {
  expect(run(3)).toMatchObject({ exitCode: 1, gets: 3, last: false });
});

test("no download follows a branch that can move", () => {
  const { curls } = run(0);
  expect(curls.filter((l) => l.includes("copy/v86")).length).toBe(2);
  for (const line of curls) expect(line).toMatch(/\/(v\d+\.\d+\.\d+|[0-9a-f]{40})\//);
});
