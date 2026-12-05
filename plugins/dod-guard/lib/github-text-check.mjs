#!/usr/bin/env node
// Checks one saved text against its GitHub cap before it is posted:
//   node <plugin-root>/lib/github-text-check.mjs --kind=<kind> --file=<path>
// Exit 0 prints { ok: true, kind, length, cap }. Exit 1 prints the problem: the
// text is over its cap or holds UTF-8 read as cp1252, nothing may be posted, and
// it must be written again. Exit 2 is a usage error, an unknown kind, or an
// unreadable file.
// biome-ignore lint/correctness/noNodejsModules: This skill helper runs under Node.js.
import process from "node:process";
import { parseArgs } from "./args.mjs";
import { misreadProblem } from "./cp1252-misread.mjs";
import { CAPS, capOf, capProblem } from "./github-text.mjs";
import { readTextFile } from "./read-text.mjs";

const USAGE = `usage: github-text-check.mjs --kind=<${Object.keys(CAPS).join("|")}> --file=<path>`;

function isRequest(args) {
  return Boolean(args?.kind && args.file) && Object.keys(args).length === 2;
}

function checkFile({ kind, file }) {
  const cap = capOf(kind);
  const text = readTextFile(file);
  const problem = misreadProblem(text, file) ?? capProblem(kind, text, file);
  const out = { ok: problem === null, kind, length: text.length, cap };
  return problem === null ? { code: 0, out } : { code: 1, out: { ...out, problem } };
}

function run(argv) {
  const args = parseArgs(argv);
  if (!isRequest(args)) {
    return { code: 2, out: { ok: false, problem: USAGE } };
  }
  try {
    return checkFile(args);
  } catch (error) {
    return { code: 2, out: { ok: false, problem: error.message } };
  }
}

const result = run(process.argv.slice(2));
process.stdout.write(`${JSON.stringify(result.out, null, 2)}\n`);
process.exitCode = result.code;
