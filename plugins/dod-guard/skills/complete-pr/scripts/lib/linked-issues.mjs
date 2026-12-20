// The issues a pull request closes, read over REST from its body and commit messages. Issue #1413.
import { sameRepository } from "../../../../lib/repository-identity.mjs";
import { ghJson, ghJsonArrayPages } from "./gh-runner.mjs";

const NAME_CHARACTERS = "[A-Za-z0-9_.-]+";
const CLOSING_KEYWORD = "\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\\s+";
const CLOSING_TARGET = `(?:(?<repository>${NAME_CHARACTERS}/${NAME_CHARACTERS}))?#(?<number>\\d+)\\b`;
const CLOSING_REFERENCE = new RegExp(CLOSING_KEYWORD + CLOSING_TARGET, "giu");

function closingMatches(text) {
  return String(text ?? "").matchAll(CLOSING_REFERENCE);
}

// A reference that spells out the default repository, in any letter case, names the default repository, so
// "Closes owner/repo#12" and "Closes #12" are the same issue.
function referenceOf(match, defaultRepository) {
  const named = match.groups.repository;
  const number = Number(match.groups.number);
  if (named && !sameRepository(named, defaultRepository)) {
    return { repository: named, number };
  }
  return { repository: defaultRepository, number };
}

// Adds the references in text that are not already collected, keyed by repository and number. GitHub
// repository names ignore letter case, so the key does too.
function collectClosingReferences(references, text, defaultRepository) {
  for (const match of closingMatches(text)) {
    const reference = referenceOf(match, defaultRepository);
    const key = `${reference.repository.toLowerCase()}#${reference.number}`;
    if (!references.has(key)) {
      references.set(key, reference);
    }
  }
}

const OTHER_REPOSITORY = "the issue belongs to another repository";

function readOwnIssue(repository, number, commandRunner) {
  const { data: currentIssue } = ghJson(["api", `repos/${repository}/issues/${number}`], [0], commandRunner);
  return { number, state: currentIssue.state.toUpperCase(), url: currentIssue.html_url ?? currentIssue.url };
}

// The issue references text names after a closing keyword, with the default repository filled in.
function closingReferences(text, defaultRepository) {
  return [...closingMatches(text)].map((match) => referenceOf(match, defaultRepository));
}

// Every closing reference in the pull request body and its commit messages, keyed by repository and number.
function readClosingReferences(repository, pullNumber, pull, commandRunner) {
  const references = new Map();
  collectClosingReferences(references, pull?.body, repository);
  const commitsEndpoint = `repos/${repository}/pulls/${pullNumber}/commits?per_page=100`;
  for (const commit of ghJsonArrayPages(commitsEndpoint, commandRunner)) {
    collectClosingReferences(references, commit?.commit?.message, repository);
  }
  return [...references.values()];
}

function isOwn(repository) {
  return (reference) => sameRepository(reference.repository, repository);
}

// The numbers of the issues of its own repository that the pull request closes, from its body and its commit
// messages the way GitHub and the merge helper count them, each once. The ordinary proof counts with this, so
// a commit that closes a second issue is refused before the merge and not found by the recorder after it.
function ownClosingNumbers(repository, pullNumber, pull, commandRunner) {
  return readClosingReferences(repository, pullNumber, pull, commandRunner)
    .filter(isOwn(repository))
    .map(({ number }) => number);
}

// Reads the closing issues of the pull request's own repository, which every merge check and completion record
// uses, and names each closing issue of another repository as skipped without reading it. A record in another
// repository never takes part in a decision (standards/project-workflow.md), and the run may have no access there,
// so that issue's state must not decide how a merge starts or ends.
function readLinkedIssues(repository, pullNumber, commandRunner) {
  const { data: pull } = ghJson(["api", `repos/${repository}/pulls/${pullNumber}`], [0], commandRunner);
  const closing = readClosingReferences(repository, pullNumber, pull, commandRunner);
  const own = isOwn(repository);
  return {
    linkedIssues: closing.filter(own).map(({ number }) => readOwnIssue(repository, number, commandRunner)),
    skippedIssues: closing
      .filter((reference) => !own(reference))
      .map((reference) => ({ issue: `${reference.repository}#${reference.number}`, reason: OTHER_REPOSITORY })),
  };
}

export { closingReferences, ownClosingNumbers, readLinkedIssues };
