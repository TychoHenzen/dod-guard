import { readBlob } from "./conflict-triage-checkout.mjs";
import { findGenerator } from "./conflict-triage-generators.mjs";

const CONTENT_CONFLICT_CODES = new Set(["UU", "AA"]);

const MODIFY_DELETE_CODES = new Set(["UD", "DU"]);

// ASSUMPTION: symlink (120000) and gitlink (160000) entries hold no text to
// merge, so a conflict on either stops the run as unclassified.
const NON_TEXT_MODES = new Set(["120000", "160000"]);

// ASSUMPTION: test files live under a test, tests, __tests__ or UnitTests
// directory (any case), carry a .test or .spec suffix, or are C# files named
// *Test.cs or *Tests.cs; the class only tells the applier the stale-test rule
// applies. UnitTests is the one C# folder named, because the triage of
// CardCleaner PR 665 recorded a file under it as source.
const TEST_DIRS = new Set(["test", "tests", "__tests__", "unittests"]);

const TEST_FILE = /\.(?:test|spec)\.[^/]+$/i;

// Case-sensitive on purpose: the capital T starts a word, so Contest.cs and Latest.cs stay source.
const CSHARP_TEST_FILE = /Tests?\.cs$/;

// The last segment is the file name, so a file called test is not a test directory.
function isTestPath(path) {
  const folders = path.split("/").slice(0, -1);
  return (
    folders.some((folder) => TEST_DIRS.has(folder.toLowerCase())) || TEST_FILE.test(path) || CSHARP_TEST_FILE.test(path)
  );
}

// A file that announces it is generated, but matches no generator the target
// repository declares, must not be hand-merged.
// ASSUMPTION: generated files announce themselves with one of these markers
// in their first lines; the rule rejects inferring generators from names.
const GENERATED_MARKER = /@generated|do not edit/i;

const GENERATED_PROBE_LINES = 5;

// Git treats a NUL byte in the first 8000 bytes as binary content.
const BINARY_PROBE_LENGTH = 8000;

function isBinary(text) {
  return text.slice(0, BINARY_PROBE_LENGTH).includes("\0");
}

function announcesGenerated(text) {
  return GENERATED_MARKER.test(text.split("\n", GENERATED_PROBE_LINES).join("\n"));
}

// The status code, the file modes, and the declared generators classify a
// path before any blob is read; null leaves the class to its content.
function classifyByIndex(conflict, generators) {
  if (!CONTENT_CONFLICT_CODES.has(conflict.code)) {
    return MODIFY_DELETE_CODES.has(conflict.code) ? "modify-delete" : "unclassified";
  }
  if (conflict.stages.some((stage) => NON_TEXT_MODES.has(stage.mode))) {
    return "unclassified";
  }
  return findGenerator(conflict.path, generators) ? "generated" : null;
}

function classifyByContent(git, conflict) {
  const sides = conflict.stages.filter((stage) => stage.stage !== 1).map((stage) => readBlob(git, stage.sha));
  if (sides.some(isBinary)) {
    return "binary";
  }
  if (sides.some(announcesGenerated)) {
    return "undeclared-generated";
  }
  return isTestPath(conflict.path) ? "test" : "source";
}

function classifyConflict(git, conflict, generators) {
  return classifyByIndex(conflict, generators) ?? classifyByContent(git, conflict);
}

export function classifyConflicts(git, conflicts, generators = []) {
  return conflicts.map(({ code, path, stages }) => ({
    class: classifyConflict(git, { code, path, stages }, generators),
    code,
    path,
  }));
}
