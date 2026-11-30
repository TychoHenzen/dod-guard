// biome-ignore lint/correctness/noNodejsModules: The command resolves the state path.
import { isAbsolute, relative, resolve, sep } from "node:path";
import { readJsonFile } from "../../../../lib/read-text.mjs";
import { UsageError } from "./conflict-triage-flags.mjs";

// The judge's decisions file states each basis once and cites it by id from
// each decision. An unset file is no judgement yet.
const JUDGEMENT_SHAPE = "bases [{ id, text }] and decisions [{ path, decision, basis, questionIds }]";

export function required(flags, name) {
  if (!flags[name]) {
    throw new UsageError(`Missing --${name}`);
  }
  return flags[name];
}

// The triage keeps no ledger in the repository: its state lives in the
// caller's scratch directory, and the durable record is the handoff comment.
export function outsideRepository(git, path) {
  const root = git(["rev-parse", "--show-toplevel"]).stdout.trim();
  const fromRoot = relative(resolve(root), resolve(path));
  // A name such as "..state.json" starts with two dots but sits inside the
  // root, so only a whole ".." first segment counts as leaving it.
  const outside = fromRoot === ".." || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot);
  if (!outside) {
    throw new UsageError(`Keep ${path} outside the repository.`);
  }
  return path;
}

export function readJsonIfSet(path) {
  return path ? readJsonFile(path) : undefined;
}

export function readJudgement(path) {
  const judged = readJsonIfSet(path) ?? { bases: [], decisions: [] };
  if (!(judged && typeof judged === "object" && Array.isArray(judged.bases) && Array.isArray(judged.decisions))) {
    throw new UsageError(`--decisions must name a JSON object of ${JUDGEMENT_SHAPE}.`);
  }
  return { bases: judged.bases, decisions: judged.decisions };
}

// The generator list is required so that "none declared" is an explicit []:
// a missing list would let a generated path be classified as source.
export function readGenerators(git, flags) {
  const generators = readJsonIfSet(outsideRepository(git, required(flags, "generators")));
  if (!Array.isArray(generators)) {
    throw new UsageError("--generators must name a JSON list; pass [] when the repository declares none.");
  }
  return generators;
}
