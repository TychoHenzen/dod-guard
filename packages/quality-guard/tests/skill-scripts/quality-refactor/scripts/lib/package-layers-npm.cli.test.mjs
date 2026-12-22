import assert from "node:assert/strict";
import test from "node:test";
import {
  layerFindings,
  layers,
  npmPackage,
} from "./package-layers-test-support.mjs";

const CONFIG = ".quality-guard.json";

test("a loop inside one layer is reported at each of its steps", (t) => {
  const found = layerFindings(t, {
    [CONFIG]: layers(["a", "b", "c", "user"]),
    "a/package.json": npmPackage("a", "b"),
    "b/package.json": npmPackage("b", "c"),
    "c/package.json": npmPackage("c", "a"),
    "user/package.json": npmPackage("user", "a"),
  });
  assert.equal(found.length, 3);
  assert.ok(found.every((line) => line.includes("layer-cycle")));
  assert.ok(!found.some((line) => line.startsWith("user/")));
});

test("an unplaced package and a name without a package are reported", (t) => {
  const found = layerFindings(t, {
    [CONFIG]: layers(["cor"]),
    "core/package.json": npmPackage("core"),
  });
  assert.equal(found.length, 2);
  assert.match(found[0], /quality-guard\.json:\d+ .*names cor,/);
  assert.match(found[1], /package core is in no layer/);
});

test("an exact name leaves the group a pattern puts it in", (t) => {
  const found = layerFindings(t, {
    [CONFIG]: layers(["lib-*"], ["lib-top"]),
    "low/package.json": npmPackage("lib-low", "lib-top"),
    "top/package.json": npmPackage("lib-top"),
  });
  assert.equal(found.length, 1);
  assert.match(found[0], /layer-direction/);
});

test("npm source cannot reach a package it does not declare", (t) => {
  const found = layerFindings(t, {
    [CONFIG]: layers(["@x/a", "@x/b", "@x/c"]),
    "package.json": { name: "root", workspaces: ["*"] },
    "a/package.json": npmPackage("@x/a", "@x/c"),
    "b/package.json": npmPackage("@x/b"),
    "c/package.json": npmPackage("@x/c"),
    "b/b.ts": "export const b = 1;\n",
    "a/a.ts": [
      'import { b } from "../b/b.js";',
      'import type { B } from "@x/b/types";',
      'const late = import("@x/b");',
      'import { c } from "@x/c";',
      'import { own } from "./own.js";',
      '// import { no } from "@x/b";',
      "const text = `import { no } from '@x/b';`;",
      "",
    ].join("\n"),
  });
  assert.deepEqual(
    found.map((line) => line.split(":").slice(0, 2).join(":")),
    [
      "a/a.ts:1 package-bypass",
      "a/a.ts:2 package-bypass",
      "a/a.ts:3 package-bypass",
    ],
  );
});

test("a repository without packageLayers gets no layer finding", (t) => {
  const found = layerFindings(t, {
    "a/package.json": npmPackage("a", "b"),
    "b/package.json": npmPackage("b", "a"),
  });
  assert.deepEqual(found, []);
});

test("a package.json that starts with a byte order mark is read", (t) => {
  const found = layerFindings(t, {
    [CONFIG]: layers(["low"], ["high"]),
    "low/package.json": `\uFEFF${JSON.stringify(npmPackage("low", "high"))}`,
    "high/package.json": npmPackage("high"),
  });
  assert.equal(found.length, 1);
  assert.match(found[0], /layer-direction/);
});
