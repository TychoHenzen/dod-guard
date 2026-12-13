import { NEEDED_SCANNER_VERSION, versionBelow } from "./scanner-version.mjs";

const SCANNER = "skills/quality-refactor/scripts/quality-scan.mjs";

function claudeInstalls(registry) {
  return (Array.isArray(registry) ? registry : [])
    .filter((entry) => String(entry.id).startsWith("quality-guard@") && entry.enabled)
    .map((entry) => ({ id: entry.id, root: entry.installPath, version: entry.version }));
}

function codexInstalls(registry) {
  return (registry?.installed ?? [])
    .filter((entry) => String(entry.pluginId).startsWith("quality-guard@") && entry.enabled)
    .map((entry) => ({ id: entry.pluginId, root: entry.source?.path, version: entry.version }));
}

function disabledClaudeIds(registry) {
  return (Array.isArray(registry) ? registry : [])
    .filter((entry) => String(entry.id).startsWith("quality-guard@") && !entry.enabled)
    .map((entry) => entry.id);
}

const DEFAULT_MARKETPLACE = "dod-guard";

function hasQualityGuardEntry(registry) {
  return (Array.isArray(registry) ? registry : []).some((entry) => String(entry?.id).startsWith("quality-guard@"));
}

// ASSUMPTION: quality-guard ships from the marketplace the dod-guard plugin came from, because both live in one
// repository. A list with no usable dod-guard entry falls back to the marketplace name the repository documents.
function marketplaceOf(registry) {
  const sibling = (Array.isArray(registry) ? registry : [])
    .map((entry) => String(entry?.id))
    .find((id) => id.startsWith("dod-guard@"));
  return sibling?.slice("dod-guard@".length) || DEFAULT_MARKETPLACE;
}

// A disabled install needs one enable command, and an absent one needs one install command. ASSUMPTION: only the
// Claude list is read for these, because no Codex enable or install command is verified.
function nextStepHint(client, registry) {
  if (client !== "claude") {
    return "";
  }
  const [first] = disabledClaudeIds(registry);
  if (first) {
    return `. It is installed but disabled; run: claude plugin enable ${first}`;
  }
  if (hasQualityGuardEntry(registry)) {
    return "";
  }
  return `. It is not installed; run: claude plugin install quality-guard@${marketplaceOf(registry)}`;
}

// An install older than the review's needed version has a scanner that rejects
// an option the review passes, so the scan would die on that option's "unknown
// option" error. The plugin list's own version field is the only source read.
// ASSUMPTION: a list entry with no x.y.z version is unknown, not old, so it
// still reaches the scanner. Only Claude gets an update command, as with the
// install and enable hints above.
function updateCommand(client, install) {
  if (client !== "claude") {
    return "";
  }
  return `; run: claude plugin update ${install.id}`;
}

function requireNeededVersion(client, install) {
  if (!versionBelow(install.version, NEEDED_SCANNER_VERSION)) {
    return;
  }
  const found = `The installed quality-guard is ${install.version}`;
  const needed = `the review needs ${NEEDED_SCANNER_VERSION} or later`;
  throw new Error(`${found}, but ${needed}. Update the quality-guard plugin${updateCommand(client, install)}`);
}

// The scanner ships in the quality-guard plugin; the client's own plugin list
// is the only trusted locator.
function scannerPath(client, registry) {
  const installs = (client === "codex" ? codexInstalls(registry) : claudeInstalls(registry)).filter(
    (install) => install.root,
  );
  if (installs.length !== 1) {
    const hint = installs.length === 0 ? nextStepHint(client, registry) : "";
    throw new Error(
      `Expected one enabled quality-guard plugin in the ${client} plugin list, found ${installs.length}${hint}`,
    );
  }
  requireNeededVersion(client, installs[0]);
  return `${installs[0].root.replaceAll("\\", "/")}/${SCANNER}`;
}

export { scannerPath };
