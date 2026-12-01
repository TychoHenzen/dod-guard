import { parseStatus } from "./conflict-triage-checkout.mjs";
import { TriageStop } from "./conflict-triage-git.mjs";

// Each glob token and the regular expression source it stands for, in match
// order: "**/" before "**", and "**" before "*".
const GLOB_TOKENS = [
  { source: "(?:.*/)?", token: "**/" },
  { source: ".*", token: "**" },
  { source: "[^/]*", token: "*" },
  { source: "[^/]", token: "?" },
];

// A character outside every glob token matches itself.
function literalToken(char) {
  return { source: char.replace(/[.+^${}()|[\]\\]/g, "\\$&"), token: char };
}

function globToken(glob, index) {
  return GLOB_TOKENS.find(({ token }) => glob.startsWith(token, index)) ?? literalToken(glob[index]);
}

function globToRegExp(glob) {
  let source = "";
  let index = 0;
  while (index < glob.length) {
    const next = globToken(glob, index);
    source += next.source;
    index += next.token.length;
  }
  return new RegExp(`^${source}$`);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

function hasPaths(generator) {
  const paths = generator?.paths;
  return Array.isArray(paths) && paths.length > 0 && paths.every(isNonEmptyString);
}

function hasCommand(generator) {
  return typeof generator.command === "string" && generator.command.trim().length > 0;
}

// A declared generator names the paths it writes and the command that writes them.
function isValidGenerator(generator) {
  return hasPaths(generator) && hasCommand(generator);
}

export function validateGenerators(generators) {
  if (!(Array.isArray(generators) && generators.every(isValidGenerator))) {
    throw new TriageStop("generators_invalid", "Each declared generator needs non-empty paths and a command.");
  }
  return generators;
}

export function findGenerator(path, generators) {
  return generators.find((generator) => generator.paths.some((glob) => globToRegExp(glob).test(path))) ?? null;
}

// After a declared generator runs, every change it leaves must be one of its
// declared outputs. A second run that still changes anything is drift.
export function checkRegeneration(git, { generators = [], expectClean = false }) {
  validateGenerators(generators);
  const changed = parseStatus(git(["status", "--porcelain=v1", "-z", "--untracked-files=all"]).stdout)
    .filter((entry) => entry.code[1] !== " ")
    .map((entry) => entry.path);
  const problems = changed.flatMap((path) => {
    if (expectClean) {
      return [{ path, problem: "the generator changed this path again (drift)" }];
    }
    if (findGenerator(path, generators)) {
      return [];
    }
    return [{ path, problem: "the generator changed a path it does not declare" }];
  });
  return { generatedPaths: changed, ok: problems.length === 0, problems };
}
