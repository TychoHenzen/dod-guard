// Previous handoffs for the conflict triage carry tests: a handoff with a preflight checkpoint, and
// the ## Conflict triage record exactly as complete-pr renders and appends it.
import { buildTriageRecord } from "../../../complete-pr/scripts/lib/triage-record.mjs";
import { checkpointRows, withCheckpoint } from "./handoff-proof-harness.mjs";

const SHA_LENGTH = 40;
const OLD_HEAD = "a".repeat(SHA_LENGTH);
const BASE = "b".repeat(SHA_LENGTH);
const MERGE = "d".repeat(SHA_LENGTH);
const OLD_HANDOFF = "## Implementation handoff\n\n- old bullet\n";

const TRIAGE = buildTriageRecord({
  bases: [{ id: "B1", text: "AC-1 keeps both values" }],
  conflicts: [{ class: "source", code: "UU", path: "src/value.txt" }],
  decisions: [{ basis: "B1", decision: "combine", path: "src/value.txt", questionIds: [] }],
  mergeSha: MERGE,
  recordedBase: BASE,
  trustedHead: OLD_HEAD,
  verification: [{ name: "npm test", result: "pass" }],
}).text;

const checkpointed = (head = OLD_HEAD) => withCheckpoint(OLD_HANDOFF, checkpointRows(head));
const checkpointOf = (handoff) => handoff.slice(handoff.indexOf("## Preflight checkpoint"));
// complete-pr appends the record after a blank line.
const triaged = (handoff, triage = TRIAGE) => `${handoff}\n${triage}`;

export { checkpointed, checkpointOf, OLD_HANDOFF, TRIAGE, triaged };
