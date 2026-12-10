import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCAN = "../../../../../skills/quality-refactor/scripts/quality-scan.mjs";
const CLI = fileURLToPath(new URL(SCAN, import.meta.url));

// The interface lives in another file, so the scan sees only the base list.
const spawner = (head, ...members) => [head, "{", ...members, "}"].join("\n");

const E1_SOURCE = [
  spawner(
    "public sealed class TestCardSpawner : ICardSpawningService",
    "    public float GetRandomOffset()",
    "    {",
    "        return 0.5f;",
    "    }",
    "    public void OnSpawned(Card card) { }",
  ),
  // The control: with no base list this method is still advice.
  spawner(
    "public sealed class Rounder",
    "    public int Twice(int x) => x * 2;",
  ),
].join("\n\n");

test("E1: the JSON report omits an interface implementation", async () => {
  const dir = await mkdtemp(join(tmpdir(), "stateless-base-list-"));
  try {
    await writeFile(join(dir, "TestCardSpawner.cs"), E1_SOURCE);
    const args = [CLI, dir, `--root=${dir}`, "--rules=stateless-method"];
    const run = spawnSync(process.execPath, [...args, "--format=json"], {
      encoding: "utf8",
    });
    assert.equal(run.status, 0, run.stderr);
    const { violations } = JSON.parse(run.stdout);
    const names = violations.map((v) => v.message.split("(")[0]);
    assert.deepEqual(names, ["Twice"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
