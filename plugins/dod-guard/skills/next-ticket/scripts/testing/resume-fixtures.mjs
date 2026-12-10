// What the resume-state tests classify: handoffs and step plans by the author around one origin tip, and a local tip.
import { ROWS_904 } from "./handoff-proof-harness.mjs";

const ME = "TychoHenzen";
// biome-ignore lint/security/noSecrets: A made-up git commit SHA, not a credential.
const TIP = "6d6c8aa1b2c3d4e5f60718293a4b5c6d7e8f9012";
const TIP_DATE = "2026-11-05T10:00:00Z";
const BEFORE = "2026-11-05T09:00:00Z";
const AFTER = "2026-11-05T12:00:00Z";
const ORIGIN = { tip: TIP, tipDate: TIP_DATE, ahead: 0 };
// biome-ignore lint/security/noSecrets: A made-up git commit SHA, not a credential.
const LOCAL_TIP = "90177339aabbccddeeff00112233445566778899";
const LOCAL_DATE = "2026-11-05T11:00:00Z";
// The file every plan names, and the Commit line of each task's plans. A test whose branch holds that task's commit
// leaves only the rule the case is about to keep the branch.
const WORK = "lib/a.mjs";
const subjectOf = (task) => `feat: build ${task} (#1)`;
// The #904 handoff's rows in the compact shape handoff-build.mjs writes, so the post-push proof passes on a handoff
// that states `head` when it runs at `head` over the #904 body.
const compactRow = ({ id, contract, status, observed }) => ({ id, contract, status, observed });
const MATRIX = (head) => JSON.stringify({ headSha: head, rows: ROWS_904.map(compactRow) });

function comment({ id, createdAt, body, login = ME, association = "OWNER" }) {
  // biome-ignore lint/style/useNamingConvention: GitHub's comment shape uses snake_case keys.
  return { id, created_at: createdAt, user: { login }, author_association: association, body };
}
const handoffComment = (id, body, login = ME) => comment({ id, createdAt: AFTER, body, login });
const handoffBody = (head) =>
  `## Implementation handoff\n\n- T1 done\n\n## Acceptance matrix\n\n\`\`\`json\n${MATRIX(head)}\n\`\`\`\n`;
const handoff = (id, head, login = ME) => handoffComment(id, handoffBody(head), login);
const planBody = (task) => `## Step plan: ${task}\n\nFile: ${WORK}\nCommit: ${subjectOf(task)}\n\nbody`;
const plan = (id, createdAt, { task = "task-2", login = ME, association = "OWNER" } = {}) =>
  comment({ id, createdAt, body: planBody(task), login, association });

export {
  AFTER,
  BEFORE,
  handoff,
  handoffComment,
  LOCAL_DATE,
  LOCAL_TIP,
  ME,
  ORIGIN,
  plan,
  subjectOf,
  TIP,
  TIP_DATE,
  WORK,
};
