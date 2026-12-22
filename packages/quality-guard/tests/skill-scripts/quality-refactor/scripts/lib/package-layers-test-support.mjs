// Scans a throwaway checkout for the layer rules only.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { writeTree } from "./formatter-width-test-support.mjs";

const SCAN = fileURLToPath(
  new URL(
    "../../../../../skills/quality-refactor/scripts/quality-scan.mjs",
    import.meta.url,
  ),
);
const RULES =
  "--rules=layer-direction,layer-cycle,layer-undeclared,package-bypass";

export const layers = (...levels) => ({
  packageLayers: levels.map((packages, index) => ({
    name: `L${index}`,
    packages,
  })),
});

export const npmPackage = (name, ...dependsOn) => ({
  name,
  dependencies: Object.fromEntries(dependsOn.map((dep) => [dep, "*"])),
});

export const csproj = (...includes) =>
  [
    "<Project>",
    ...includes.map((path) => `<ProjectReference Include="${path}" />`),
    "</Project>",
    "",
  ].join("\n");

/** Returns each finding as "file:line rule: message". */
export function layerFindings(t, tree) {
  const root = mkdtempSync(join(tmpdir(), "package-layers-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeTree(root, tree);
  const run = spawnSync(
    process.execPath,
    [SCAN, ".", "--format=json", `--root=${root}`, RULES],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout)
    .violations.map((v) => `${v.file}:${v.line} ${v.rule}: ${v.message}`)
    .sort();
}
