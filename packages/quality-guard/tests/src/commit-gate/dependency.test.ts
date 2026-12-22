import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeCurrentCycles } from "#commit-gate/dependency-current";
import { parseQualityConfig } from "../../../src/commit-gate/config.js";

test("reports the complete normalized current cycle", () => {
  const config = parseQualityConfig("{}");
  const result = analyzeCurrentCycles(
    [
      { path: "src/a.ts", imports: ["./b"] },
      { path: "src/b.ts", imports: ["./a"] },
    ],
    config,
  );
  assert.deepEqual(result, [
    {
      kind: "cycle",
      cycle: ["src/a.ts", "src/b.ts", "src/a.ts"],
    },
  ]);
});

test("excludes test and generated modules", () => {
  const config = parseQualityConfig(
    '{"generatedPaths":["generated/**"],"testPaths":["test/**"]}',
  );
  assert.deepEqual(
    analyzeCurrentCycles(
      [
        { path: "src/a.ts", imports: ["../generated/driver"] },
        { path: "generated/driver.ts", imports: ["../src/a"] },
        { path: "test/a.test.ts", imports: ["../src/a"] },
      ],
      config,
    ),
    [],
  );
});
