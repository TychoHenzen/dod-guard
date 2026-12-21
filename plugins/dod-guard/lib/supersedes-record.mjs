// Reads each replacement root's `supersedes` record. The closure plan and select-next both read
// a snapshot's records through snapshotSupersedes, so they hold the same issues.
import { markdownSection } from "./acceptance-criteria.mjs";
import { indexSnapshot, issueFor } from "./closure-index.mjs";
import { jsonBlock, subsections } from "./record-readers.mjs";

const ISSUE_REFERENCE = /^([\w.-]+\/[\w.-]+)#\d+$/;

function namesOtherRepository(entry, repository) {
  if (typeof entry !== "string") {
    return false;
  }
  const reference = ISSUE_REFERENCE.exec(entry);
  return Boolean(reference) && reference[1].toLowerCase() !== String(repository).toLowerCase();
}

function supersedesEntryError(entry, repository) {
  if (Number.isInteger(entry) && entry > 0) {
    return null;
  }
  if (namesOtherRepository(entry, repository)) {
    return `names cross-repository issue ${entry}`;
  }
  return `has malformed entry ${JSON.stringify(entry)}`;
}

function supersedesValueError(value, repository) {
  if (!Array.isArray(value) || value.length === 0) {
    return "is not a non-empty array";
  }
  const problem = value.map((entry) => supersedesEntryError(entry, repository)).find(Boolean);
  if (problem) {
    return problem;
  }
  if (new Set(value).size !== value.length) {
    return "repeats an issue number";
  }
  return null;
}

// A record cannot name an issue without writing its number, so every number in an unreadable
// record's text is an issue it may name. Erring toward too many only holds more issues.
function unreadableRecord(error, records) {
  const mentioned = new Set(records.join("\n").match(/\d+/g) ?? []);
  return { error, mentioned: [...mentioned].map(Number) };
}

// Returns { numbers: [] } when the body has no record, { numbers } for a valid
// record, and { error, mentioned } naming why the record cannot be used and the
// numbers its text spells.
function parseSupersedes(body, repository) {
  const records = subsections(markdownSection(body, "Implementation notes"), "supersedes");
  if (records.length === 0) {
    return { numbers: [] };
  }
  if (records.length > 1) {
    return unreadableRecord("duplicate supersedes record", records);
  }
  const block = jsonBlock(records[0]);
  const problem = block.error || supersedesValueError(block.value, repository);
  if (problem) {
    return unreadableRecord(`supersedes record ${problem}`, records);
  }
  return { numbers: block.value };
}

// `roots` maps each root to the issues its readable record names. `unreadable` maps each root whose
// record cannot be read to the numbers that record's text spells.
function supersedesRecords(index) {
  const roots = new Map();
  const unreadableRoots = new Map();
  const errors = [];
  for (const number of index.order) {
    const { numbers = [], error, mentioned } = parseSupersedes(issueFor(index, number)?.body, index.repository);
    if (error) {
      errors.push({ issue: number, reasons: [error] });
      unreadableRoots.set(number, mentioned);
    }
    if (numbers.length > 0) {
      roots.set(number, numbers);
    }
  }
  return { roots, unreadable: unreadableRoots, errors };
}

// The records of a whole snapshot: the listed issues', and the archived replacement roots' from
// `archivedReplacements`. A record that cannot be read is no error on an archived issue itself, so
// `errors` names listed issues only.
function snapshotSupersedes(snapshot, index) {
  const listed = supersedesRecords(index);
  const extra = snapshot?.archivedReplacements;
  if (!extra) {
    return listed;
  }
  const own = indexSnapshot({ ...snapshot, items: extra.items, issues: extra.issues, pullRequests: [] });
  const archived = supersedesRecords(own);
  return {
    roots: new Map([...listed.roots, ...archived.roots]),
    unreadable: new Map([...listed.unreadable, ...archived.unreadable]),
    errors: listed.errors,
  };
}

// The issues one body's readable record names.
function namedOriginals(body, repository) {
  return parseSupersedes(body, repository).numbers ?? [];
}

function rootsNaming(roots, original) {
  return [...roots].filter(([, numbers]) => numbers.includes(original)).map(([root]) => root);
}

// Whether a body carries a supersedes record at all, readable or not. The snapshot builder uses it
// to pick the archived Project items whose delivery an original still waits on.
function hasSupersedesRecord(body) {
  return subsections(markdownSection(body, "Implementation notes"), "supersedes").length > 0;
}

export { hasSupersedesRecord, namedOriginals, rootsNaming, snapshotSupersedes, supersedesRecords };
