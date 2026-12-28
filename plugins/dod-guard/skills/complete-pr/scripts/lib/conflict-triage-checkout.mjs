const UNMERGED_CODES = new Set(["DD", "AU", "UD", "UA", "DU", "AA", "UU"]);

export function parseStatus(output) {
  const entries = [];
  const fields = output.split("\0");
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    if (field.length < 4) {
      continue;
    }
    const code = field.slice(0, 2);
    entries.push({ code, path: field.slice(3) });
    // A rename or copy carries its source path in the next field.
    if (code[0] === "R" || code[0] === "C") {
      index += 1;
    }
  }
  return entries;
}

export function pendingPaths(git) {
  return parseStatus(git(["status", "--porcelain=v1", "-z", "--untracked-files=all"]).stdout).map(
    (entry) => entry.path,
  );
}

export function readHead(git) {
  return git(["rev-parse", "HEAD"]).stdout.trim();
}

export function currentBranch(git) {
  return git(["rev-parse", "--abbrev-ref", "HEAD"]).stdout.trim();
}

export function readMergeHead(git) {
  const result = git(["rev-parse", "-q", "--verify", "MERGE_HEAD"], [0, 1]);
  return result.status === 0 ? result.stdout.trim() : null;
}

export function objectId(git, spec) {
  const result = git(["rev-parse", "-q", "--verify", spec], [0, 1, 128]);
  return result.status === 0 ? result.stdout.trim() : null;
}

export function readBlob(git, spec) {
  return git(["cat-file", "blob", spec]).stdout;
}

export function headParents(git) {
  const [, ...parents] = git(["rev-list", "--parents", "-n", "1", "HEAD"]).stdout.trim().split(" ");
  return parents;
}

export function parentsMatch(parents, trustedHead, recordedBase) {
  return parents.length === 2 && parents[0] === trustedHead && parents[1] === recordedBase;
}

function readStages(git, path) {
  return git(["ls-files", "-u", "-z", "--", `:(literal)${path}`])
    .stdout.split("\0")
    .filter(Boolean)
    .map((line) => {
      const [mode, sha, stage] = line.split("\t")[0].split(" ");
      return { mode, sha, stage: Number(stage) };
    });
}

export function listConflicts(git) {
  return parseStatus(git(["status", "--porcelain=v1", "-z", "--untracked-files=no"]).stdout)
    .filter((entry) => UNMERGED_CODES.has(entry.code))
    .map(({ code, path }) => ({ code, path, stages: readStages(git, path) }));
}
