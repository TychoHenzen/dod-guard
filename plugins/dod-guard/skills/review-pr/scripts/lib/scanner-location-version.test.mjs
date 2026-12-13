import assert from "node:assert/strict";
import test from "node:test";
import { scannerPath } from "./scanner-location.mjs";
import { NEEDED_SCANNER_VERSION } from "./scanner-version.mjs";

const SCANNER = "skills/quality-refactor/scripts/quality-scan.mjs";
const CLAUDE_RESOLVED = `C:/cache/quality-guard/${SCANNER}`;
const UPDATE = "claude plugin update quality-guard@dod-guard";
// The release before the first one whose scanner accepts --settings-root. Any later raise of the needed version
// keeps it too old.
const TOO_OLD = "0.8.8";

function claudeInstall(version) {
  return [{ id: "quality-guard@dod-guard", version, enabled: true, installPath: "C:\\cache\\quality-guard" }];
}

function codexInstall(version) {
  const source = { path: "C:\\m\\packages\\quality-guard" };
  return { installed: [{ pluginId: "quality-guard@dod-guard", version, enabled: true, source }] };
}

const tooOldMessage = (installed) =>
  `The installed quality-guard is ${installed}, but the review needs ${NEEDED_SCANNER_VERSION} or later. ` +
  "Update the quality-guard plugin";

test("a Claude install older than the needed version stops with both versions and the update command", () => {
  assert.throws(
    () => scannerPath("claude", claudeInstall(TOO_OLD)),
    (error) => error.message === `${tooOldMessage(TOO_OLD)}; run: ${UPDATE}`,
  );
});

test("a Codex install older than the needed version names both versions and gives no Claude command", () => {
  assert.throws(
    () => scannerPath("codex", codexInstall(TOO_OLD)),
    (error) => error.message === tooOldMessage(TOO_OLD),
  );
});

test("an install at or above the needed version still resolves the scanner", () => {
  for (const version of [NEEDED_SCANNER_VERSION, "99.0.0"]) {
    assert.equal(scannerPath("claude", claudeInstall(version)), CLAUDE_RESOLVED, version);
    assert.equal(scannerPath("codex", codexInstall(version)), `C:/m/packages/quality-guard/${SCANNER}`, version);
  }
});

test("the version parts compare as numbers, so 0.10.0 is not older than 0.9.0", () => {
  assert.equal(scannerPath("claude", claudeInstall("0.10.0")), CLAUDE_RESOLVED);
  assert.equal(scannerPath("claude", claudeInstall("1.0.0")), CLAUDE_RESOLVED);
});

test("an install whose list entry has no x.y.z version is unknown, not old", () => {
  for (const version of [undefined, null, "", "latest", "0.8"]) {
    assert.equal(scannerPath("claude", claudeInstall(version)), CLAUDE_RESOLVED, String(version));
  }
});

test("a disabled or absent install keeps its own message even when the list shows an old version", () => {
  const disabled = [{ id: "quality-guard@dod-guard", version: "0.1.0", enabled: false, installPath: "a" }];
  assert.throws(
    () => scannerPath("claude", disabled),
    (error) => error.message.includes("found 0") && error.message.includes("claude plugin enable"),
  );
  assert.throws(
    () => scannerPath("claude", []),
    (error) => error.message.includes("found 0") && error.message.includes("claude plugin install"),
  );
});
