import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { MANIFEST_DIRECTORY } from "./preflight-fixture.mjs";
import { registryFor, wrapRegistry } from "./preflight-registry.mjs";
import { registeredRegistry } from "./registered-root-fixture.mjs";

export const OTHER_PLUGIN = "quality-guard";
export const OTHER_VERSION = "0.8.9";

const ENTRIES = {
  codex: (registry) => registry.installed,
  claude: (registry) => registry,
};

const OTHER_IDENTITY = {
  codex: { pluginId: `${OTHER_PLUGIN}@dod-guard-monorepo`, name: OTHER_PLUGIN },
  claude: { id: `${OTHER_PLUGIN}@dod-guard` },
};

// The registered root of a plugin that is not dod-guard: a manifest and no publish skill.
export async function createOtherPluginRoot(fixture, manifest = {}) {
  const root = join(fixture.parent, OTHER_PLUGIN);
  const directory = join(root, MANIFEST_DIRECTORY[fixture.client]);
  await mkdir(directory, { recursive: true });
  const content = { name: OTHER_PLUGIN, version: OTHER_VERSION, ...manifest };
  await writeFile(join(directory, "plugin.json"), JSON.stringify(content));
  return root;
}

// The inventory entries of dod-guard at its released version, as the fixture's client lists them.
export function dodGuardEntries(fixture) {
  return ENTRIES[fixture.client](registeredRegistry(fixture.client, fixture.registeredRoot));
}

// The inventory entries of the other plugin; overrides change what the client reports about it.
export function otherPluginEntries(fixture, otherRoot, overrides = {}) {
  const { client } = fixture;
  const registry = registryFor(client, otherRoot, { version: OTHER_VERSION, ...OTHER_IDENTITY[client], ...overrides });
  return ENTRIES[client](registry);
}

// A client inventory that lists dod-guard and the other plugin.
export function inventoryWithOtherPlugin(fixture, otherRoot, overrides = {}) {
  const entries = [...dodGuardEntries(fixture), ...otherPluginEntries(fixture, otherRoot, overrides)];
  return wrapRegistry(fixture.client, entries);
}
