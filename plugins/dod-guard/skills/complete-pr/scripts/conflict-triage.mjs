#!/usr/bin/env node
// biome-ignore lint/correctness/noNodejsModules: This shipped command runs in Node.
import process from "node:process";
import { runCommand } from "./lib/conflict-triage-command.mjs";
import { parseFlags, USAGE, UsageError } from "./lib/conflict-triage-flags.mjs";
import { createGitRunner, TriageStop } from "./lib/conflict-triage-git.mjs";

const [command, ...rest] = process.argv.slice(2);
try {
  const result = await runCommand(command, parseFlags(rest), { git: createGitRunner(process.cwd()) });
  process.stdout.write(typeof result === "string" ? result : `${JSON.stringify(result, null, 2)}\n`);
  if (result?.ok === false) {
    process.exitCode = 1;
  }
} catch (error) {
  if (error instanceof UsageError || command === undefined) {
    process.stderr.write(`${error.message}\n${USAGE}`);
    process.exitCode = 2;
  } else if (error instanceof TriageStop) {
    process.stdout.write(`${JSON.stringify(error, null, 2)}\n`);
    process.exitCode = 1;
  } else {
    process.stderr.write(`conflict-triage failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
