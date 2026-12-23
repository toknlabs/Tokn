import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { afterEach, beforeEach } from "node:test";
import { ArgError, parseArgs } from "../src/args.js";
import { autosyncCommand } from "../src/commands/autosync.js";
import { loadConfig, saveConfig, updateConfig } from "../src/core/config.js";
import { plist, serviceUnit, stableNode } from "../src/core/scheduler.js";
import { codexSource } from "../src/core/sources/codex.js";
import { checkForUpdate } from "../src/core/update.js";
import { duration } from "../src/ui/format.js";
import { VERSION } from "../src/version.js";

const realFetch = globalThis.fetch;
const realPlatform = process.platform;
const realWrite = process.stdout.write;
const env = { ...process.env };
let home = "";

beforeEach(async () => {
  home = await fs.mkdtemp(path.join(os.tmpdir(), "tokn-test-"));
  process.env.TOKN_CONFIG_DIR = path.join(home, "tokn");
  process.env.CLAUDE_CONFIG_DIR = path.join(home, "claude");
  process.env.CODEX_HOME = path.join(home, "codex");
  delete process.env.TOKN_HOST;
  delete process.env.TOKN_NO_UPDATE_CHECK;
  // No scheduler on this "platform", so `autosync on` and `off` cannot reach
  // the background jobs of the machine running the tests.
  Object.defineProperty(process, "platform", { value: "win32" });
});

afterEach(async () => {
  globalThis.fetch = realFetch;
  process.stdout.write = realWrite;
  Object.defineProperty(process, "platform", { value: realPlatform });
  process.env = { ...env };
  await fs.rm(home, { recursive: true, force: true });
});

async function autosync(sub: string): Promise<number> {
  process.stdout.write = (() => true) as typeof process.stdout.write;
  try {
    return await autosyncCommand(parseArgs(["autosync", sub]));
  } finally {
    process.stdout.write = realWrite;
  }
}

test("a misspelt flag stops the command", () => {
  assert.throws(() => parseArgs(["sync", "--dryrun"]), ArgError);
  assert.throws(() => parseArgs(["sync", "--dryrun=true"]), ArgError);
  assert.throws(() => parseArgs(["link", "--no-browsr"]), ArgError);
  assert.equal(parseArgs(["sync", "--dry-run"]).flags["dry-run"], true);
  assert.equal(parseArgs(["link", "--no-browser"]).flags.browser, false);
  assert.equal(parseArgs(["scan", "--json=false"]).flags.json, false);
  assert.equal(parseArgs(["scan", "--last=7"]).flags.last, "7");
});

test("a setting saved during a long scan survives it", async () => {
  await saveConfig({ host: "https://a.test", token: "t" });
  await updateConfig({ autosync: { enabled: false } });
  await updateConfig({ lastSyncAt: "2026-12-01T00:00:00Z" });
  const config = await loadConfig();
  assert.equal(config.token, "t");
  assert.equal(config.autosync?.enabled, false);
  assert.deepEqual(await fs.readdir(process.env.TOKN_CONFIG_DIR!), ["config.json"]);
});

test("a one-off host is not kept, except with the token it issued", async () => {
  await saveConfig({ host: "https://a.test" });
  process.env.TOKN_HOST = "http://localhost:3000";
  await updateConfig({ lastSyncRows: 1 });
  delete process.env.TOKN_HOST;
  assert.equal((await loadConfig()).host, "https://a.test");

  process.env.TOKN_HOST = "http://localhost:3000";
  await saveConfig({ ...(await loadConfig()), token: "t" }, { keepHost: true });
  delete process.env.TOKN_HOST;
  assert.equal((await loadConfig()).host, "http://localhost:3000");
});

test("autosync edits a linked settings file in place, and only when it must", async () => {
  const dir = process.env.CLAUDE_CONFIG_DIR!;
  const target = path.join(home, "dotfiles.json");
  await fs.mkdir(dir);
  const original = '{"env":{"KEY":"x"}}';
  await fs.writeFile(target, original, { mode: 0o600 });
  await fs.symlink(target, path.join(dir, "settings.json"));

  // Nothing of ours in it: `off` leaves every byte alone.
  assert.equal(await autosync("off"), 0);
  assert.equal(await fs.readFile(target, "utf8"), original);

  assert.equal(await autosync("on"), 0);
  assert.ok((await fs.lstat(path.join(dir, "settings.json"))).isSymbolicLink());
  assert.equal((await fs.stat(target)).mode & 0o777, 0o600);
  const settings = JSON.parse(await fs.readFile(target, "utf8"));
  assert.equal(settings.env.KEY, "x");
  assert.equal(settings.hooks.SessionStart.length, 1);
  assert.equal((await loadConfig()).autosync?.enabled, true);
});

test("autosync can be turned on before Claude Code has a settings folder", async () => {
  assert.equal(await autosync("on"), 0);
  await fs.access(path.join(process.env.CLAUDE_CONFIG_DIR!, "settings.json"));
});

test("autosync off works past a settings file it cannot read", async () => {
  await fs.mkdir(process.env.CLAUDE_CONFIG_DIR!);
  const file = path.join(process.env.CLAUDE_CONFIG_DIR!, "settings.json");
  await fs.writeFile(file, "{ broken");
  await updateConfig({ autosync: { enabled: true } });
  assert.equal(await autosync("off"), 1);
  assert.equal((await loadConfig()).autosync?.enabled, false);
  assert.equal(await fs.readFile(file, "utf8"), "{ broken");
});

test("asking for an update ignores an earlier no, and says when it could not check", async () => {
  const release = { version: "99.0.0", dist: { tarball: "https://registry.npmjs.org/toknhq/x.tgz", integrity: "sha512-x" } };
  globalThis.fetch = (async () => Response.json(release)) as typeof fetch;
  const config = { host: "https://a.test", update: { declined: "99.0.0" } };
  assert.equal(await checkForUpdate(config), null);
  assert.deepEqual(await checkForUpdate(config, { force: true }), { current: VERSION, latest: "99.0.0" });

  globalThis.fetch = (async () => { throw new Error("offline"); }) as typeof fetch;
  assert.equal(await checkForUpdate(config), null);
  await assert.rejects(checkForUpdate(config, { force: true }), /could not reach/);
});

test("the background job gets quoted paths, its settings, and a node that outlives an upgrade", () => {
  const unit = serviceUnit("x", ["/a b/node", "/c%d/$e.js", "autosync"], [["CODEX_HOME", '/q "r"/$s']]);
  assert.match(unit, /^ExecStart="\/a b\/node" "\/c%%d\/\$\$e\.js" "autosync"$/m);
  assert.match(unit, /^Environment="CODEX_HOME=\/q \\"r\\"\/\$s"$/m);
  assert.match(plist({ label: "l", args: ["n"], env: [["CODEX_HOME", "/a&b"]] }), /<key>CODEX_HOME<\/key><string>\/a&amp;b</);
  assert.doesNotMatch(plist({ label: "l", args: ["n"] }), /EnvironmentVariables/);

  const cellar = "/opt/homebrew/Cellar/node@22/22.13.0/bin/node";
  assert.equal(stableNode(cellar, () => true), "/opt/homebrew/opt/node@22/bin/node");
  assert.equal(stableNode(cellar, () => false), cellar);
  assert.equal(stableNode("/usr/bin/node", () => true), "/usr/bin/node");
});

test("codex: archived sessions count, and a copied reading does not", async () => {
  const reading = (at: string, total: number) =>
    JSON.stringify({
      type: "event_msg",
      timestamp: at,
      payload: { type: "token_count", info: { last_token_usage: { input_tokens: 10 }, total_token_usage: { input_tokens: total } } },
    });
  const live = path.join(process.env.CODEX_HOME!, "sessions");
  const archived = path.join(process.env.CODEX_HOME!, "archived_sessions");
  await fs.mkdir(live, { recursive: true });
  await fs.mkdir(archived, { recursive: true });
  const first = reading("2026-12-01T12:00:00Z", 10);
  await fs.writeFile(path.join(live, "rollout-a.jsonl"), first);
  // A copy of `a` that went on, and another conversation that happens to match its total.
  await fs.writeFile(path.join(live, "rollout-b.jsonl"), `${first}\n${reading("2026-12-01T12:05:00Z", 20)}`);
  await fs.writeFile(path.join(archived, "rollout-c.jsonl"), reading("2026-12-01T13:00:00Z", 10));
  await fs.writeFile(path.join(archived, "rollout-a.jsonl"), first);

  const { events, stats } = await codexSource.collect({});
  assert.equal(events.length, 3);
  assert.equal(stats.duplicates, 1);
});

test("a duration never shows sixty seconds", () => {
  assert.equal(duration(119_600), "2m 0s");
  assert.equal(duration(61_000), "1m 1s");
});
