// The resume-state command run at the #904 tip on handoffs that handoff-build.mjs writes, for the stale-handoff route
// tests, and the evidence edits that make those handoffs differ.
import { build, evidenceFor } from "./handoff-build-harness.mjs";
import { BODY_TEXT, HEAD_904 } from "./handoff-proof-harness.mjs";
import { handoffComment, TIP_DATE } from "./resume-fixtures.mjs";
import { runResume } from "./resume-repo.mjs";

// biome-ignore lint/security/noSecrets: A made-up git commit SHA, not a credential.
const OLDER = "3b1f0e2a9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f";
const AT_TIP = { tip: HEAD_904, tipDate: TIP_DATE, ahead: 3 };

// Classifies the branch at the #904 tip, whose newest handoff is `text`. Without `root` the checkout is no repository,
// so a classification that read the branch's commits to restart it would exit 2.
function resume(t, text, { body = BODY_TEXT, comments = [] } = {}) {
  const result = runResume(t, { comments: [handoffComment(1, text), ...comments], body, tip: AT_TIP });
  if (result.code !== 0) {
    throw new Error(`resume-state exited ${result.code}: ${result.err}`);
  }
  return JSON.parse(result.out);
}

// A handoff that handoff-build.mjs writes at the #904 tip, with every row passing unless `edit` changes the evidence.
async function builtHandoff({ body = BODY_TEXT, edit = () => undefined, previous = null } = {}) {
  const evidence = evidenceFor();
  edit(evidence);
  const built = await build(evidence, body, previous);
  if (built.code !== 0) {
    throw new Error(`handoff-build exited ${built.code}: ${built.err}`);
  }
  return built.out;
}

const withNewRow = (evidence) => {
  evidence.rows.R11 = { observed: "R11 was seen at the head.", status: "pass" };
};
const failingR4 = (evidence) => {
  evidence.rows.R4.status = "failed";
};

// The #904 handoff's rows at the tip, with R4 still bound to an older commit.
function withR4AtOlder(row) {
  if (row.id !== "R4") {
    return row;
  }
  return { ...row, headSha: OLDER };
}

export { builtHandoff, failingR4, OLDER, resume, withNewRow, withR4AtOlder };
