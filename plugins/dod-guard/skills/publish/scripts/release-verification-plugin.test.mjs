import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { runPowerShell } from "./harness/maintenance-harness.mjs";
import { createRealHelperFixture } from "./harness/real-helper-fixture.mjs";
import { releaseVerificationPath, runReleaseVerification } from "./harness/release-harness.mjs";

const windowsOnly = { skip: process.platform !== "win32" };
const RELEASED = "quality-guard";
const STALE_MANIFEST = JSON.stringify({ name: RELEASED, version: "0.8.8" });

test(
  "E1: a quality-guard release verifies against quality-guard's registration in each client",
  windowsOnly,
  async (t) => {
    const fixture = await createRealHelperFixture(t);

    const outcome = runReleaseVerification("", fixture, RELEASED);

    assert.equal(outcome.Success, true, outcome.Error);
    assert.equal(outcome.Stage, "complete");
    assert.equal(outcome.Plugin, RELEASED);
    assert.equal(outcome.ExpectedVersion, "0.8.9");
    assert.equal(outcome.Git.RemoteHead, outcome.PublishedSha);
    assert.equal(outcome.Protection.AdminEnabled, true);
    assert.equal(outcome.RequiredChecks.Names.length, 4);
    for (const client of ["codex", "claude"]) {
      assert.equal(outcome.Clients[client].Version, "0.8.9", client);
      assert.equal(
        outcome.Clients[client].PluginRoot.toLowerCase(),
        realpathSync.native(fixture.otherPluginRoot).toLowerCase(),
      );
    }
    assert.equal(outcome.Clients.codex.PluginIdentity.pluginId, "quality-guard@dod-guard-monorepo");
    assert.equal(outcome.Clients.claude.PluginIdentity.id, "quality-guard@dod-guard");
  },
);

test(
  "E2: a client that still lists the old version fails at its stage and names the plugin and both versions",
  windowsOnly,
  async (t) => {
    for (const [client, stage] of [
      ["codex", "codex-stale"],
      ["claude", "claude-stale"],
    ]) {
      const fixture = await createRealHelperFixture(t);
      // The helper holds the manifest to the registration, so the stale registration's manifest is stale too.
      await writeFile(join(fixture.otherPluginRoot, `.${client}-plugin`, "plugin.json"), STALE_MANIFEST);

      const outcome = runReleaseVerification(stage, fixture, RELEASED);

      assert.equal(outcome.Success, false, client);
      assert.equal(outcome.Stage, `${client}-preflight`, client);
      const versions = "expected version for quality-guard: expected 0.8.9, registered 0.8.8";
      assert.equal(outcome.Error, `${client} registration version does not match ${versions}`, client);
    }
  },
);

test("a release whose plugin is not registered fails even though dod-guard is", windowsOnly, async (t) => {
  const fixture = await createRealHelperFixture(t);

  const outcome = runReleaseVerification("plugin-missing", fixture, RELEASED);

  assert.equal(outcome.Success, false);
  assert.equal(outcome.Stage, "codex-preflight");
  assert.match(outcome.Error, /enabled quality-guard registration; found 0/);
});

test("a verification that names no plugin stops instead of checking dod-guard", windowsOnly, () => {
  const sha = "0123456789abcdef0123456789abcdef01234567";
  const command = [
    ". $env:DOD_GUARD_RELEASE_VERIFICATION",
    `Invoke-ReleaseVerification -Owner o -Repo r -PublishedSha ${sha} -ExpectedParentSha ${sha} -ExpectedVersion 1.0.0`,
  ].join("\n");

  const result = runPowerShell(command, { DOD_GUARD_RELEASE_VERIFICATION: releaseVerificationPath });

  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}\n${result.stderr}`, /missing mandatory parameters: Plugin/);
});
