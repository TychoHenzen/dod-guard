import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { runCli } from "./closure.mjs";
import { capture, saved, shippedPlan } from "./fixtures/closure-cli.mjs";
import { recordedSnapshot } from "./lib/harness/closure-snapshots.mjs";

test("the shipped plan command prints the planned close for a verified root", async () => {
  const file = await saved("snapshot.json", recordedSnapshot({ roots: [840] }));
  const plan = shippedPlan(file);
  assert.deepEqual(
    plan.closes.map(({ issue, rule }) => [issue, rule]),
    [[777, "replaced-original"]],
  );
});

test("the command rejects an unknown command or a missing flag", () => {
  const invalid = [
    [],
    ["close"],
    ["plan"],
    ["plan", "snapshot.json"],
    ["record", "--repository=a/b"],
    ["plan", "--snapshot=snapshot.json", "--hierarchy=epic"],
  ];
  for (const argv of invalid) {
    const io = capture();
    assert.equal(runCli(argv, io), 2, argv.join(" "));
    assert.match(io.text.err, /usage: closure\.mjs plan --snapshot=<file\.json>/);
  }
});

test("annotate --output writes the same snapshot it prints without --output", async () => {
  const file = await saved("snapshot.json", recordedSnapshot({ roots: [840] }));
  const printedIo = capture();
  assert.equal(runCli(["annotate", `--snapshot=${file}`], printedIo), 0, printedIo.text.err);
  const printed = JSON.parse(printedIo.text.out);

  const target = join(dirname(file), "annotated.json");
  const io = capture();
  assert.equal(runCli(["annotate", `--snapshot=${file}`, `--output=${target}`], io), 0, io.text.err);
  assert.deepEqual(JSON.parse(readFileSync(target, "utf8")), printed);
  assert.deepEqual(Object.keys(JSON.parse(io.text.out)), ["output", "repository", "items"]);
});

test("annotate rejects an empty --output", async () => {
  const file = await saved("snapshot.json", recordedSnapshot({ roots: [840] }));
  const io = capture();
  assert.equal(runCli(["annotate", `--snapshot=${file}`, "--output="], io), 2);
  assert.equal(io.text.out, "");
});
