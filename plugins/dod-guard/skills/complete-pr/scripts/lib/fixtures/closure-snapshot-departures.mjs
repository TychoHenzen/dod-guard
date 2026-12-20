// The one-value departures of the closure snapshot tests. Each departure plants
// a name the shared pattern rejects where the builder reads one from GitHub
// data. A departure that plants it beside a valid name a fallback could read
// keeps that valid name, so only the rejection itself can fail the build.
import { FOREIGN, pull, REPO_URL } from "./rest-shapes.mjs";
import { fieldOf, itemOf } from "./closure-snapshot-edits.mjs";

// A repository name the shared pattern rejects, planted by the departures below.
const DEEP_SEEK = "TychoHenzen/Deep+Seek";

const DEPARTURES = {
  "item-name": (pages) => {
    itemOf(pages, "PVTI_f11").content.repository.full_name = DEEP_SEEK;
  },
  "repository-field": (pages) => {
    fieldOf(pages, "PVTI_t11", "Repository").value = { full_name: DEEP_SEEK };
  },
  "parent-url": (pages) => {
    fieldOf(pages, "PVTI_t12", "Parent issue").value = {
      repository_url: REPO_URL,
      url: `https://api.github.com/repos/${DEEP_SEEK}/issues/10`,
      number: 10,
    };
  },
  "linked-pull-url": (pages) => {
    const rejected = pull(78, {
      repo: DEEP_SEEK,
      sha: "d8".repeat(20),
      state: "open",
      merged: false,
    });
    rejected.base.repo.full_name = FOREIGN;
    fieldOf(pages, "PVTI_t12", "Linked pull requests").value.push(rejected);
  },
  "linked-pull-base": (pages) => {
    const rejected = pull(79, {
      repo: FOREIGN,
      sha: "d9".repeat(20),
      state: "open",
      merged: false,
    });
    // ok() drops an undefined url when it serializes the page, so the builder
    // reads the url as absent.
    rejected.url = undefined;
    rejected.base.repo.full_name = DEEP_SEEK;
    fieldOf(pages, "PVTI_t12", "Linked pull requests").value.push(rejected);
  },
  "head-repository": (pages) => {
    const linked = fieldOf(pages, "PVTI_t12", "Linked pull requests");
    linked.value[0].head.repo.full_name = DEEP_SEEK;
  },
};
const REJECTED_NAMES = Object.keys(DEPARTURES);

export { DEPARTURES, REJECTED_NAMES };
