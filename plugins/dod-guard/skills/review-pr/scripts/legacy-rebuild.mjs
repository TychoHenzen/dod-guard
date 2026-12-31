#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import process from "node:process";
import { parseArgs } from "../../../lib/args.mjs";
import { loadBuildInput } from "./lib/build-command.mjs";
import { validArgs } from "./lib/command-args.mjs";
import { rebuildLegacyOriginal } from "./lib/legacy-original-build.mjs";

const args = parseArgs(process.argv.slice(2));
if (!validArgs("build", args) || args["files-out"]) {
  process.stderr.write(
    "Usage: legacy-rebuild.mjs --head=<sha> --scan=<json> --diff=<diff> --pbi=<json> " +
      "--sub-issues=<json> --plan=<json> --results=<json> --merge=<json> --answers=<json> --out=<json>\n",
  );
  process.exit(3);
}
const rebuilt = rebuildLegacyOriginal(loadBuildInput(args));
writeFileSync(args.out, `${JSON.stringify(rebuilt, null, 2)}\n`);
process.stdout.write(
  `${JSON.stringify({ state: "rebuilt", head: rebuilt.commit_id, groups: rebuilt.comments.length })}\n`,
);
