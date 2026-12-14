// The closure CLI helpers the closure tests share: temp snapshot files, the
// captured output of runCli and the shipped plan command.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { after } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../closure.mjs", import.meta.url));

// Every directory these helpers create, removed when the importing test file
// finishes. node --test runs each test file in its own process, so this hook
// belongs to that file's run.
const scratchDirectories = [];

after(async () => {
  const removals = scratchDirectories.map((directory) =>
    rm(directory, { recursive: true, force: true }),
  );
  await Promise.all(removals);
});

async function scratchDirectory(prefix) {
  const directory = await mkdtemp(join(tmpdir(), prefix));
  scratchDirectories.push(directory);
  return directory;
}

async function saved(name, value) {
  const file = join(await scratchDirectory("closure-"), name);
  await writeFile(file, JSON.stringify(value));
  return file;
}

async function savedText(name, text) {
  const file = join(await scratchDirectory("closure-"), name);
  await writeFile(file, text);
  return file;
}

function capture() {
  const text = { out: "", err: "" };
  return {
    text,
    stdout: { write: (chunk) => (text.out += chunk) },
    stderr: { write: (chunk) => (text.err += chunk) },
  };
}

function shippedPlan(file) {
  const run = spawnSync(
    process.execPath,
    [SCRIPT, "plan", `--snapshot=${file}`],
    { encoding: "utf8" },
  );
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout);
}

function methodOf(args) {
  return args.includes("--method") ? args[args.indexOf("--method") + 1] : "GET";
}

export { capture, methodOf, saved, savedText, scratchDirectory, shippedPlan };
