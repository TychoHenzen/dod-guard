import assert from "node:assert/strict";
import test from "node:test";
import { layerFindings, layers } from "./package-layers-test-support.mjs";

const CONFIG = ".quality-guard.json";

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

test("a registry crate is not the local crate of the same name", (t) => {
  const found = layerFindings(t, {
    [CONFIG]: layers(["low"], ["log"]),
    "low/Cargo.toml": '[package]\nname = "low"\n[dependencies]\nlog = "1"\n',
    "log/Cargo.toml": '[package]\nname = "log"\n',
  });
  assert.deepEqual(found, []);
});
