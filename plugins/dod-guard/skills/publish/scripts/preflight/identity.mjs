const repository = "https://github.com/TychoHenzen/dod-guard.git";

// The plugin that ships this helper and the publish skill. Only its registration is also judged
// against the loaded root and the publish skill; any other plugin of the marketplace is judged on
// its registration and manifest alone.
export const LOADED_PLUGIN = "dod-guard";

const CODEX_MARKETPLACE = "dod-guard-monorepo";
const CLAUDE_MARKETPLACE = "dod-guard";

export function summary(client, entry) {
  if (client === "codex") {
    return {
      pluginId: entry?.pluginId,
      name: entry?.name,
      marketplaceName: entry?.marketplaceName,
      version: entry?.version,
      installed: entry?.installed,
      enabled: entry?.enabled,
      sourcePath: entry?.source?.path,
      marketplaceSource: entry?.marketplaceSource,
    };
  }
  return { id: entry?.id, version: entry?.version, enabled: entry?.enabled, installPath: entry?.installPath };
}

export function isPluginEntry(client, entry, plugin) {
  if (client === "codex") {
    const id = typeof entry?.pluginId === "string" ? entry.pluginId : "";
    return entry?.name === plugin || id.split("@")[0] === plugin;
  }
  const id = typeof entry?.id === "string" ? entry.id : "";
  return id.split("@")[0] === plugin;
}

function marketplaceSourceIsExpected(source) {
  return source?.sourceType === "git" && source?.source === repository;
}

function codexIdentity(plugin) {
  return { pluginId: `${plugin}@${CODEX_MARKETPLACE}`, name: plugin, marketplaceName: CODEX_MARKETPLACE };
}

function codexIdentityIsExpected(entry, plugin) {
  return (
    Object.entries(codexIdentity(plugin)).every(([key, value]) => entry[key] === value) &&
    marketplaceSourceIsExpected(entry.marketplaceSource)
  );
}

export function identityIsExpected(client, entry, plugin) {
  if (client === "codex") return codexIdentityIsExpected(entry, plugin);
  return entry.id === `${plugin}@${CLAUDE_MARKETPLACE}`;
}

export function expectedIdentity(client, plugin) {
  if (client === "codex") {
    return { ...codexIdentity(plugin), marketplaceSource: { sourceType: "git", source: repository } };
  }
  return { id: `${plugin}@${CLAUDE_MARKETPLACE}` };
}
