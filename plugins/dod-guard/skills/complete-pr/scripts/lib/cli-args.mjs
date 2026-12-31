// Parses the complete-pr command line into one request, or null when the usage is wrong.
const HEAD_PATTERN = /^[0-9a-f]{40}$/i;
const CHILD_LIST = /^[1-9]\d*(?:,[1-9]\d*)*$/;
const SWITCHES = {
  "--dry-run": "dryRun",
  "--no-linked-issue": "noLinkedIssue",
  "--ordinary": "ordinary",
  "--recover-merged": "recoverMerged",
  "--squash": "squash",
};
const VALUE_FLAGS = {
  "--children": "children",
  "--exclude-ancestor": "excludeAncestor",
  "--squash-title": "squashTitle",
  "--squash-body": "squashBody",
  "--handoff-file": "handoffFile",
  "--pushed-head": "pushedHead",
  "--repo-dir": "repoDir",
};

function readFlag(options, rest) {
  const flag = rest.shift();
  if (Object.hasOwn(SWITCHES, flag)) {
    options[SWITCHES[flag]] = true;
    return true;
  }
  if (Object.hasOwn(VALUE_FLAGS, flag)) {
    options[VALUE_FLAGS[flag]] = rest.shift() ?? "";
    return true;
  }
  return false;
}

function parseFlags(flags) {
  const options = {
    children: null,
    dryRun: false,
    excludeAncestor: null,
    handoffFile: null,
    noLinkedIssue: false,
    ordinary: false,
    pushedHead: null,
    recoverMerged: false,
    repoDir: null,
    squash: false,
    squashTitle: null,
    squashBody: null,
  };
  const rest = [...flags];
  while (rest.length > 0) {
    if (!readFlag(options, rest)) {
      return null;
    }
  }
  return options;
}

function validMode(options) {
  if (options.recoverMerged) {
    return options.pushedHead === null && !options.squash;
  }
  return !options.dryRun && HEAD_PATTERN.test(options.pushedHead ?? "");
}

function validTarget(repository, pullNumber) {
  return Boolean(repository) && Number.isInteger(pullNumber) && pullNumber > 0;
}

function routeCount(options) {
  return [options.handoffFile !== null, options.ordinary, options.noLinkedIssue].filter(Boolean).length;
}

// Only the structured route names children, as a comma list of issue numbers.
function validChildren(options) {
  return options.children === null || (options.handoffFile !== null && CHILD_LIST.test(options.children));
}

function validRoute(options) {
  return routeCount(options) === 1 && options.handoffFile !== "" && validChildren(options);
}

function validSquash(options) {
  const { squash, excludeAncestor, squashTitle, squashBody } = options;
  if (!squash) return [excludeAncestor, squashTitle, squashBody].every((value) => value === null);
  return HEAD_PATTERN.test(excludeAncestor ?? "") && Boolean(squashTitle?.trim()) && Boolean(squashBody?.trim());
}

function validOptions(options) {
  return validMode(options) && options.repoDir !== "" && validRoute(options) && validSquash(options);
}

function childNumbers(text) {
  if (text === null) {
    return [];
  }
  return text.split(",").map(Number);
}

function parseArguments(argv) {
  const [repository, pullNumberText, ...flags] = argv;
  const pullNumber = Number.parseInt(pullNumberText, 10);
  const options = parseFlags(flags);
  if (!(options && validTarget(repository, pullNumber) && validOptions(options))) {
    return null;
  }
  return { ...options, children: childNumbers(options.children), pullNumber, repository };
}

export { parseArguments };
