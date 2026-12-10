// Delivery data for the closure helper's test snapshots, built from the GitHub state
// recorded on 2026-10-09 at master 29a028ba. Epic #683 has sub-issues
// #775-#778, which delivery roots #818 (PR #819), #820 (PR #835), #840, and
// #841 replace. The live #683 group was since closed by owner decision, so the
// fixture rebuilds it as it stood before those closes: the four sub-issues and
// #683 open. #840 and #841 have not merged; their pull requests #901 and #902
// and those SHAs are synthetic. #831 (PR #836, child #832) and #833 (PR #839)
// are the closed-and-Done deliveries that carry no completion record.

const REPOSITORY = "TychoHenzen/dod-guard";
const FOREIGN_REPOSITORY = "TychoHenzen/DeepSeekCustom";
const PROJECT = Object.freeze({
  owner: "TychoHenzen",
  number: 2,
  statusFieldId: "PVTSSF_status",
  doneOptionId: "option-done",
});

const DELIVERIES = Object.freeze({
  818: {
    pull: 819,
    ref: "codex/818-align-scanner-rules-clean-code",
    head: "c10d2a15af8c9158d392d42348d7f0e107d98efa",
    merge: "2e1af2c3cb6270197077320c9252fb5150d0304a",
    replaces: 775,
  },
  820: {
    pull: 835,
    ref: "codex/820-normalize-quality-guard-severity-profile-contracts",
    head: "444bd4e285f69e06a59e04cb12af665dd58f2c70",
    merge: "acf083ab18eb6056ba611584a1bbc1edcf677ec0",
    replaces: 776,
  },
  840: {
    pull: 901,
    ref: "codex/840-quiet-false-positives",
    head: "8400000000000000000000000000000000000840",
    merge: "8400000000000000000000000000000000000901",
    replaces: 777,
  },
  841: {
    pull: 902,
    ref: "codex/841-prove-severity-migration",
    head: "8410000000000000000000000000000000000841",
    merge: "8410000000000000000000000000000000000902",
    replaces: 778,
  },
  831: {
    pull: 836,
    ref: "codex/831-route-goal-sdlc-stages-by-intelligence-vs-effort",
    head: "e783f4269c5627f4ad10efdb97dfc12a9918da83",
    merge: "8f7b04b0c735453e1487ca1fd0b7a308ccb39fee",
  },
  833: {
    pull: 839,
    ref: "codex/833-add-automated-merge-conflict-triage-to-the-delivery",
    head: "1c54e77441ea83b644f0e034f21071372cabd113",
    merge: "29a028ba2b0be18ce89625555576786269821239",
  },
});

// The merge result of #840's pull request, closing each linked issue.
function mergeResult(linked) {
  return {
    pullNumber: DELIVERIES[840].pull,
    trustedHead: DELIVERIES[840].head,
    mergeCommitSha: DELIVERIES[840].merge,
    linkedIssues: linked.map((number) => ({ number, state: "CLOSED" })),
  };
}

export { DELIVERIES, FOREIGN_REPOSITORY, mergeResult, PROJECT, REPOSITORY };
