import assert from "node:assert/strict";
import test from "node:test";
import {
  csproj,
  layerFindings,
  layers,
  npmPackage,
} from "./package-layers-test-support.mjs";

const CONFIG = ".quality-guard.json";

test("a .NET reference to a higher layer is reported at its line", (t) => {
  const found = layerFindings(t, {
    [CONFIG]: layers(["Core"], ["App"]),
    "src/Core/Core.csproj": csproj("..\\App\\App.csproj"),
    "src/App/App.csproj": csproj("..\\Core\\Core.csproj"),
  });
  assert.deepEqual(found, [
    "src/Core/Core.csproj:2 layer-direction: Core depends on App, " +
      'which points up from layer "L0" to layer "L1"',
  ]);
});

test("a commented-out .NET reference is no dependency", (t) => {
  const found = layerFindings(t, {
    [CONFIG]: layers(["Core"], ["App"]),
    "Core/Core.csproj": `<!-- ${csproj("../App/App.csproj")} -->\n`,
    "App/App.csproj": csproj("$(MSBuildThisFileDirectory)../Core/Core.csproj"),
  });
  assert.deepEqual(found, []);
});

test("a .NET reference the scan cannot expand is reported", (t) => {
  const found = layerFindings(t, {
    [CONFIG]: layers(["Core"]),
    "Core/Core.csproj": csproj("$(Other)/App.csproj"),
  });
  assert.equal(found.length, 1);
  assert.match(found[0], /layer-undeclared: .*\$\(Other\)/);
});

test("Cargo path, renamed, target and workspace dependencies count", (t) => {
  const manifest = (name, table) => `[package]\nname = "${name}"\n\n${table}\n`;
  const found = layerFindings(t, {
    [CONFIG]: layers(["a", "b", "c", "d"], ["top"]),
    "Cargo.toml":
      '[workspace]\nmembers = ["*"]\n\n[workspace.dependencies]\n' +
      'shared = { path = "top", package = "top" }\n',
    "top/Cargo.toml": manifest("top", ""),
    "a/Cargo.toml": manifest(
      "a",
      '[dependencies]\ntop = { version = "1", path = "../top" }',
    ),
    "b/Cargo.toml": manifest(
      "b",
      '[target."cfg(windows)".dependencies.renamed]\npath = "../top"',
    ),
    "c/Cargo.toml": manifest("c", "[dependencies]\nshared.workspace = true"),
    "d/Cargo.toml": manifest(
      "d",
      '[dev-dependencies]\ntop = { path = "../top" }',
    ),
  });
  assert.deepEqual(
    found.map((line) => line.split(":").slice(0, 2).join(":")),
    [
      "a/Cargo.toml:5 layer-direction",
      "b/Cargo.toml:4 layer-direction",
      "c/Cargo.toml:5 layer-direction",
    ],
  );
});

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
