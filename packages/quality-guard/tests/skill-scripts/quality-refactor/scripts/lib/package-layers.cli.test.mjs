import assert from "node:assert/strict";
import test from "node:test";
import {
  csproj,
  layerFindings,
  layers,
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

test("quotes and a condition do not hide a .NET reference", (t) => {
  const found = layerFindings(t, {
    [CONFIG]: layers(["A", "B"], ["App"]),
    "A/A.csproj": "<ProjectReference Include='../App/App.csproj' />\n",
    "B/B.csproj":
      "<ProjectReference Condition=\"'$(V)' > '1'\" " +
      'Include="../App/App.csproj" />\n',
    "App/App.csproj": csproj(),
  });
  assert.equal(found.length, 2);
  assert.ok(found.every((line) => line.includes("layer-direction")));
});

test("wildcard and shared .NET references are reported", (t) => {
  const found = layerFindings(t, {
    [CONFIG]: layers(["Core"]),
    "Core/Core.csproj": csproj("../*/*.csproj"),
    "Directory.Build.props": csproj("App/App.csproj"),
  });
  assert.equal(found.length, 2);
  assert.match(found[0], /Core\.csproj:2 layer-undeclared/);
  assert.match(found[1], /Directory\.Build\.props:2 layer-undeclared/);
});

test("a registry crate is not the local crate of the same name", (t) => {
  const found = layerFindings(t, {
    [CONFIG]: layers(["low"], ["log"]),
    "low/Cargo.toml": '[package]\nname = "low"\n[dependencies]\nlog = "1"\n',
    "log/Cargo.toml": '[package]\nname = "log"\n',
  });
  assert.deepEqual(found, []);
});
