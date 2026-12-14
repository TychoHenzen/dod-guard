// Argument reading for handoff-proof.mjs. Every problem the caller can fix is a UsageError, which the
// entry point reports as exit 2. handoff-proof-files.mjs reads the files the options name.
import { parseArgs } from "../../../lib/args.mjs";
import { UsageError } from "./handoff-proof-files.mjs";

const SUBCOMMAND_HINT = "the first argument must be the refinement, post-push, or finalization subcommand";
const POST_PUSH_ONLY = new Set(["handoff-file", "head-sha"]);
const BODY = ["body-file", "path"];
const POST_PUSH = {
  allowed: new Set(["body-file", "children", "handoff-file", "head-sha"]),
  required: [BODY, ["handoff-file", "path"], ["head-sha", "sha"]],
};
// finalization holds the checkpoint rows to the base branch's protection, so it cannot run without that read.
const FINALIZATION = {
  allowed: new Set([...POST_PUSH.allowed, "protection-file"]),
  required: [...POST_PUSH.required, ["protection-file", "path"]],
};
const SUBCOMMANDS = Object.freeze({
  refinement: { allowed: new Set(["body-file", "children", "pbi-format", "plans", "root"]), required: [BODY] },
  "post-push": POST_PUSH,
  finalization: FINALIZATION,
});

function unknownOptionError(unknown, subcommand) {
  if (subcommand === "refinement" && POST_PUSH_ONLY.has(unknown)) {
    return new UsageError(`--${unknown} only applies to post-push`);
  }
  return new UsageError(`unknown option --${unknown}`);
}

// An option given without a value parses as "true" or "", and neither names a
// file or a head.
function requireOptions(options, required) {
  for (const [name, placeholder] of required) {
    if (!options[name] || options[name] === "true") {
      throw new UsageError(`--${name}=<${placeholder}> is required`);
    }
  }
}

// A bare switch parses as "true"; a written value is refused.
function switchOption(options, name) {
  if (options[name] === undefined) {
    return false;
  }
  if (options[name] === "true") {
    return true;
  }
  throw new UsageError(`--${name} takes no value`);
}

function optionsFrom(argv) {
  const [subcommand, ...rest] = argv;
  if (!Object.hasOwn(SUBCOMMANDS, subcommand)) {
    throw new UsageError(SUBCOMMAND_HINT);
  }
  const spec = SUBCOMMANDS[subcommand];
  const options = parseArgs(rest);
  if (options === null) {
    throw new UsageError(`unexpected argument ${rest.find((item) => !item.startsWith("--"))}`);
  }
  const unknown = Object.keys(options).find((name) => !spec.allowed.has(name));
  if (unknown) {
    throw unknownOptionError(unknown, subcommand);
  }
  requireOptions(options, spec.required);
  return { subcommand, options };
}

export { optionsFrom, switchOption };
