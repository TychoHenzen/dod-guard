#!/usr/bin/env node
// validate-plugins - structural validation of Claude Code plugin configuration.
//
// Checks the things npm and tsc cannot: that plugin.json / .mcp.json /
// marketplace.json agree with each other, with package.json, and with the files
// that actually exist on disk - plus the repo-wide content rules (every JSON
// parses, nothing ships a credential or a developer's home directory, and
// everything a plugin needs is tracked by git).
//
// Exit codes:
//   0  everything consistent
//   1  violations found
//   3  usage error

import { dirname, join, relative, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import {
  checkGitTracked,
  checkJsonSyntax,
  checkOrphanPluginContent,
  checkShippedContent,
  createTrackedPredicate,
  listCheckedFiles,
} from "./lib/content-checks.mjs";
import { createPluginChecks } from "./lib/plugin-checks.mjs";
import { checkScannerVersion } from "./lib/scanner-version-check.mjs";
import { checkStandalonePlugins, loadStandalonePlugins } from "./lib/standalone-checks.mjs";
import { discoverPluginWorkspaces } from "./lib/workspace-discovery.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PACKAGES_DIR = join(ROOT, "packages");

const violations = [];

function report(file, message) {
  violations.push({ file: relative(ROOT, file).replace(/\\/g, "/") || ".", message });
}

function summarize(packages, standalone, counts) {
  const skillCount = packages.reduce((n, p) => n + p.skills.length, counts.standaloneSkillCount);
  const agentCount = packages.reduce((n, p) => n + p.agents.length, counts.standaloneAgentCount);
  const pluginCount = packages.length + standalone.length;
  const { styleCount, hookCount, jsonCount, contentCount } = counts;
  const components = `${skillCount} skills, ${agentCount} agents, ${styleCount} output styles`;
  const files = `${hookCount} standalone hooks, ${jsonCount} JSON files, ${contentCount} shipped docs`;
  return `${pluginCount} plugins, ${components}, ${files}`;
}

function emitResult(scanned) {
  if (violations.length === 0) {
    process.stdout.write(`plugin configuration OK - ${scanned}\n`);
    return 0;
  }
  process.stdout.write(`plugin configuration FAILED - ${violations.length} violation(s) across ${scanned}\n\n`);
  for (const v of violations) process.stdout.write(`  ${v.file}\n    ${v.message}\n`);
  return 1;
}

// Everything after the per-package manifest checks: the code-free plugins, then
// the repository-wide content rules. Returns the counts the summary prints.
async function checkStandaloneAndContent({ packages, standalone, isTracked, checks }) {
  const standaloneCounts = checkStandalonePlugins(standalone, report);
  for (const plugin of standalone) {
    checks.checkStandaloneHooks(plugin);
    await checks.checkOpenCodeAdapter(plugin);
  }
  const checkedFiles = listCheckedFiles(ROOT, report) ?? [];
  const jsonCount = checkJsonSyntax(ROOT, report, checkedFiles);
  checkOrphanPluginContent(ROOT, report, checkedFiles);
  const contentCount = checkShippedContent(ROOT, report, checkedFiles);
  checkGitTracked([...packages, ...standalone], report, isTracked);
  return {
    styleCount: standaloneCounts.styleCount,
    hookCount: standaloneCounts.hookCount,
    standaloneSkillCount: standaloneCounts.skillCount,
    standaloneAgentCount: standaloneCounts.agentCount,
    jsonCount,
    contentCount,
  };
}

async function main() {
  const packages = discoverPluginWorkspaces(PACKAGES_DIR);
  const standalone = loadStandalonePlugins(ROOT);
  if (packages.length === 0) {
    process.stderr.write("no plugin packages found under packages/\n");
    return 3;
  }

  const isTracked = createTrackedPredicate(ROOT, report);
  const checks = createPluginChecks(report, isTracked);
  for (const pkg of packages) checks.checkPackage(pkg, packages);
  checks.checkMarketplace(join(ROOT, ".claude-plugin", "marketplace.json"), packages, true);
  checkScannerVersion(ROOT, report);

  const counts = await checkStandaloneAndContent({ packages, standalone, isTracked, checks });
  return emitResult(summarize(packages, standalone, counts));
}

process.exitCode = await main();
