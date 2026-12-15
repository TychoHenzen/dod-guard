import assert from "node:assert/strict";
import test from "node:test";
import { plansOf, withResult } from "./harness/step-plan-lines.mjs";
import { proxyRemainder } from "./step-plan-proxy.mjs";

test("E2: reads a proxy scope in double quotes or backticks, so a folder name may hold a space", () => {
  const [plan] = plansOf(
    'Proxy check: alpha in "my tools"',
    "Proxy check: beta|gamma in `my tools\\sub`",
    'Proxy check: say "hi" in lib',
  );

  assert.deepEqual(plan.proxies, [
    { pattern: "alpha", scope: "my tools" },
    { pattern: "beta|gamma", scope: "my tools/sub" },
    { pattern: 'say "hi"', scope: "lib" },
  ]);
  assert.deepEqual(plan.errors, []);
});

test("E2: a proxy scope with a space and no quotes, or with a closing mark missing, is a malformed line", () => {
  const lines = [
    "Proxy check: alpha in my tools",
    'Proxy check: alpha in "my tools',
    "Proxy check: alpha in `my tools",
  ];
  const [plan] = plansOf(...lines);

  assert.deepEqual(plan.proxies, []);
  assert.deepEqual(
    plan.errors,
    lines.map((line) => `step plan T1 has a malformed proxy check line: ${line}`),
  );
});

test("E1: a hit in a path with a space is reported in quotes, as a File line must spell it", () => {
  const [plan] = plansOf("File: lib/a.mjs", 'Proxy check: alpha in "my tools"');
  const result = { searched: 2, hits: ["lib/a.mjs", "my tools/a.mjs"] };

  assert.deepEqual(proxyRemainder([withResult(plan, result)]), [
    'step plan T1 proxy check "alpha" in "my tools" hits "my tools/a.mjs", which no File line names',
  ]);
});
