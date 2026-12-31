import { stop } from "./completion-error.mjs";

const SHA = /^[0-9a-f]{40}$/u;

export function requireSha(value, what) {
  if (!SHA.test(value ?? "")) stop("squash_proof_missing", `Missing ${what} for guarded squash.`);
  return value;
}

function cleanPart(value) {
  return (
    typeof value === "string" &&
    value.trim() === value &&
    value.length > 0 &&
    !value.includes("\r") &&
    !value.includes("\0")
  );
}

function validMessage({ squashTitle, squashBody }) {
  return cleanPart(squashTitle) && !squashTitle.includes("\n") && cleanPart(squashBody);
}

export function validSquash(options) {
  const { squash, excludeAncestor, squashTitle, squashBody } = options;
  if (!squash) return [excludeAncestor, squashTitle, squashBody].every((value) => value === null);
  return SHA.test(excludeAncestor ?? "") && validMessage(options);
}

export function requireSquashAllowed(options, repository) {
  if (!options.squash) return;
  if (repository.squashMergeAllowed !== true) {
    stop("squash_not_allowed", "This repository does not allow squash merging.");
  }
  if (!validMessage(options)) stop("squash_message_missing", "Explicit clean squash title and body are required.");
  requireSha(options.pushedHead, "accepted pushed head");
  requireSha(options.excludeAncestor, "excluded ancestor");
}
