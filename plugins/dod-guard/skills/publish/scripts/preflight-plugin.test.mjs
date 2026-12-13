import assert from "node:assert/strict";
import { realpath } from "node:fs/promises";
import { test } from "node:test";
import { assertRejected, CLIENTS } from "./harness/preflight-fixture.mjs";
import { createReleaseFixture, RELEASED_VERSION, runRegistered } from "./harness/registered-root-fixture.mjs";
import {
  createOtherPluginRoot,
  dodGuardEntries,
  inventoryWithOtherPlugin,
  OTHER_PLUGIN,
  OTHER_VERSION,
  otherPluginEntries,
} from "./harness/preflight-plugin-fixture.mjs";
import { wrapRegistry } from "./harness/preflight-registry.mjs";

const OTHER_PINS = ["--plugin", OTHER_PLUGIN];
const OTHER_IDENTITY = {
  codex: (identity) => identity.pluginId,
  claude: (identity) => identity.id,
};
const FOREIGN_MARKETPLACE = {
  codex: { marketplaceName: "other-marketplace" },
  claude: { id: `${OTHER_PLUGIN}@other` },
};
const OTHER_ID = {
  codex: `${OTHER_PLUGIN}@dod-guard-monorepo`,
  claude: `${OTHER_PLUGIN}@dod-guard`,
};

test("judges the plugin it is named for, not dod-guard, with or without the registered-root option", async (t) => {
  for (const client of CLIENTS) {
    const fixture = await createReleaseFixture(t, client);
    const otherRoot = await createOtherPluginRoot(fixture);
    const registry = inventoryWithOtherPlugin(fixture, otherRoot);
    for (const pins of [OTHER_PINS, [...OTHER_PINS, "--registered-root"]]) {
      const result = runRegistered(fixture, registry, pins);

      assert.equal(result.status, 0, `${client} ${pins}: ${result.stderr}`);
      assert.equal(result.response.version, OTHER_VERSION, client);
      assert.equal(OTHER_IDENTITY[client](result.response.pluginIdentity), OTHER_ID[client], client);
      assert.equal(result.response.pluginRoot, await realpath(otherRoot), client);
      assert.equal(result.response.requested.plugin, OTHER_PLUGIN, client);
    }
  }
});

test("a plugin other than dod-guard has no publish skill to resolve", async (t) => {
  for (const client of CLIENTS) {
    const fixture = await createReleaseFixture(t, client);
    const result = runRegistered(
      fixture,
      inventoryWithOtherPlugin(fixture, await createOtherPluginRoot(fixture)),
      OTHER_PINS,
    );

    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.response.skillPath, undefined, client);
  }
});

test("naming dod-guard is the same as naming no plugin", async (t) => {
  for (const client of CLIENTS) {
    const fixture = await createReleaseFixture(t, client);
    const registry = inventoryWithOtherPlugin(fixture, await createOtherPluginRoot(fixture));
    const unnamed = runRegistered(fixture, registry, ["--registered-root"]);
    const named = runRegistered(fixture, registry, ["--plugin", "dod-guard", "--registered-root"]);

    assert.equal(unnamed.status, 0, unnamed.stderr);
    assert.equal(named.response.version, RELEASED_VERSION, client);
    assert.deepEqual({ ...named.response, requested: {} }, { ...unnamed.response, requested: {} }, client);
  }
});

test("fails closed on a missing, disabled, duplicate, foreign, or contradicted registration of the named plugin", async (t) => {
  for (const client of CLIENTS) {
    const fixture = await createReleaseFixture(t, client);
    const otherRoot = await createOtherPluginRoot(fixture);
    const inventory = (overrides) => inventoryWithOtherPlugin(fixture, otherRoot, overrides);
    const other = otherPluginEntries(fixture, otherRoot);
    const cases = [
      [
        "missing",
        wrapRegistry(client, dodGuardEntries(fixture)),
        /installed and enabled quality-guard registration; found 0/,
      ],
      ["disabled", inventory({ enabled: false }), /quality-guard registration; found 0/],
      ["duplicate", wrapRegistry(client, [...dodGuardEntries(fixture), ...other, ...other]), /registration; found 2/],
      [
        "foreign marketplace",
        inventory(FOREIGN_MARKETPLACE[client]),
        /enabled quality-guard registration does not match/,
      ],
    ];
    for (const [label, registry, reason] of cases) {
      assertRejected(runRegistered(fixture, registry, OTHER_PINS), reason, `${client} ${label}`);
    }
  }
});

test("fails closed when the named plugin's manifest disagrees with its registration", async (t) => {
  for (const [label, manifest] of [
    ["stale version", { version: "0.8.8" }],
    ["another plugin's name", { name: "dod-guard" }],
  ]) {
    for (const client of CLIENTS) {
      const fixture = await createReleaseFixture(t, client);
      const otherRoot = await createOtherPluginRoot(fixture, manifest);
      const result = runRegistered(fixture, inventoryWithOtherPlugin(fixture, otherRoot), OTHER_PINS);

      assertRejected(result, /manifest name or version disagrees/, `${client} ${label}`);
    }
  }
});

test("the version pin still applies to a plugin other than dod-guard", async (t) => {
  const fixture = await createReleaseFixture(t, "codex");
  const registry = inventoryWithOtherPlugin(fixture, await createOtherPluginRoot(fixture));
  const result = runRegistered(fixture, registry, [...OTHER_PINS, "--version", "0.8.8"]);

  assertRejected(result, /requested version does not exactly match/);
  assert.equal(result.response.observed.skillPath, "unavailable");
});

test("rejects a plugin name that is malformed, repeated, or paired with a publish-skill pin", async (t) => {
  const fixture = await createReleaseFixture(t, "claude");
  const registry = inventoryWithOtherPlugin(fixture, await createOtherPluginRoot(fixture));
  const cases = [
    ["malformed", ["--plugin", "quality-guard@dod-guard"], /Invalid --plugin/],
    ["repeated", [...OTHER_PINS, ...OTHER_PINS], /Invalid or duplicate argument: --plugin/],
    ["missing value", ["--plugin"], /Invalid or duplicate argument: --plugin/],
    ["skill pin", [...OTHER_PINS, "--skill-path", fixture.registeredRoot], /Invalid --skill-path/],
  ];
  for (const [label, pins, reason] of cases) {
    assertRejected(runRegistered(fixture, registry, pins), reason, label);
  }
});
