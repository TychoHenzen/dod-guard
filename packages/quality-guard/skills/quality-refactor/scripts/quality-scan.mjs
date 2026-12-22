#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import { buildConfig } from "./lib/config.mjs";
import {
  ExclusionConfigError,
  loadRepoConfig,
} from "./lib/exclusion-config.mjs";
import { USAGE, parseArgs, validate } from "./quality-scan-options.mjs";
import { run } from "./quality-scan-run.mjs";
import process from "node:process";

// Adds the repository's own settings to the options and returns null, or
// returns the message of a settings file that cannot be used.
function applyRepoConfig(options) {
  if (options.noConfig) return null;
  try {
    const repo = loadRepoConfig(options.settingsRoot ?? options.root);
    options.excludes.push(...repo.excludePaths);
    options.registeredAttributes.push(...repo.registeredAttributes);
    options.packageLayers = {
      settled: repo.packageLayers,
      proposed: loadRepoConfig(options.layersRoot ?? options.root)
        .packageLayers,
    };
    return null;
  } catch (error) {
    if (!(error instanceof ExclusionConfigError)) throw error;
    return error.message;
  }
}

function main(argv) {
  const options = parseArgs(argv);
  if (options.help) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  const problem = options.error ?? validate(options);
  if (problem) {
    process.stderr.write(`${problem}\n\n${USAGE}\n`);
    return 3;
  }
  const configProblem = applyRepoConfig(options);
  if (configProblem) {
    process.stderr.write(`${configProblem}\n`);
    return 3;
  }
  const { registeredAttributes, packageLayers } = options;
  return run(options, buildConfig({ registeredAttributes, packageLayers }));
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = main(process.argv.slice(2));
