import assert from "node:assert/strict";
import { test } from "node:test";
import { parseQualityConfig } from "../../../src/commit-gate/config.js";
import { analyzeCurrentArchitecture } from "#commit-gate/current-architecture";
import { analyzeDesignSmells } from "#commit-gate/design-smells/design-smells";

test("reports only configured low-level configuration defaults", () => {
  const config = parseQualityConfig(
    JSON.stringify({
      pathGroups: { infrastructure: ["src/infra/**"] },
      lowLevelPathGroups: ["infrastructure"],
    }),
  );
  const files = [
    {
      path: "src/infra/Client.ts",
      imports: [],
      references: [],
      types: [],
      configurationDefaults: [
        { method: "run", parameter: "timeout", defaultValue: "30", line: 2 },
      ],
    },
    {
      path: "src/app/Client.ts",
      imports: [],
      references: [],
      types: [],
      configurationDefaults: [
        { method: "run", parameter: "timeout", defaultValue: "30", line: 2 },
      ],
    },
  ];
  const result = analyzeDesignSmells({
    beforeFiles: [],
    afterFiles: files,
    affectedPaths: ["src/infra/Client.ts", "src/app/Client.ts"],
    config,
  });
  assert.deepEqual(result, [
    {
      kind: "configurable-data",
      path: "src/infra/Client.ts",
      group: "infrastructure",
      method: "run",
      parameter: "timeout",
      defaultValue: "30",
      line: 2,
    },
  ]);
  assert.equal(
    analyzeCurrentArchitecture(files, config).configurableData.length,
    1,
  );
});
