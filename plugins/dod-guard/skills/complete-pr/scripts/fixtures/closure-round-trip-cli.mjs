// Takes a snapshot from the real builder through the later closure stages for
// the round-trip tests: build it, run a closure command on it, then
// select-next.
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { runCli } from "../closure.mjs";
import { REPOSITORY } from "../lib/harness/closure-deliveries.mjs";
import { fakeRest } from "../lib/closure-snapshot.test-support.mjs";
import { capture, saved, scratchDirectory } from "./closure-cli.mjs";

const SELECT_NEXT = fileURLToPath(
  new URL("../../../goal-sdlc/scripts/select-next.mjs", import.meta.url),
);

// Writes the snapshot through runCli(["snapshot"]) and reads the file back,
// so every later stage receives exactly what the builder wrote.
async function builtSnapshot(routes) {
  const directory = await scratchDirectory("closure-round-trip-");
  const file = join(directory, "snapshot.json");
  const io = capture();
  const argv = ["snapshot", `--repository=${REPOSITORY}`, `--output=${file}`];
  const code = runCli(argv, {
    runner: fakeRest(routes).runner,
    ...io,
  });
  if (code !== 0) {
    throw new Error(`closure snapshot failed: ${io.text.err}`);
  }
  return { file, snapshot: JSON.parse(await readFile(file, "utf8")) };
}

function closureJson(argv, runner) {
  const io = capture();
  if (runCli(argv, { runner, ...io }) !== 0) {
    throw new Error(`closure ${argv[0]} failed: ${io.text.err}`);
  }
  return JSON.parse(io.text.out);
}

async function selectNextOf(snapshot) {
  const file = await saved("annotated.json", snapshot);
  const run = spawnSync(
    process.execPath,
    [SELECT_NEXT, `--snapshot=${file}`],
    { encoding: "utf8" },
  );
  if (run.status !== 0) {
    throw new Error(`select-next failed: ${run.stderr}`);
  }
  return JSON.parse(run.stdout);
}

export { builtSnapshot, closureJson, selectNextOf };
