// Pins the order a built handoff lists the fields of each acceptance matrix row in,
// whatever order the evidence entry writes them.
import assert from "node:assert/strict";
import test from "node:test";
import { readHandoffMatrix } from "../../../lib/handoff-matrix.mjs";
import { render } from "./handoff-comment-render.mjs";

const SHA_LENGTH = 40;
// Any issue number serves, as a deferral is checked for shape only.
const TAKEN_BY = 1055;
const TRAILING_COMMA = /,$/u;
const HEAD = "b".repeat(SHA_LENGTH);
const carryForward = { paths: ["lib/a.mjs"], fromHead: "a".repeat(SHA_LENGTH) };
const FIXED = ["id", "contract", "status", "observed"];

const ROWS = [
  {
    planned: { id: "R1", contract: "AC-1" },
    entry: { deferredTo: [TAKEN_BY], carryForward, reason: "carried", status: "pass", observed: "seen" },
    keys: [...FIXED, "reason", "carryForward", "deferredTo"],
  },
  {
    planned: { id: "R2", contract: "AC-2" },
    entry: { notExercised: ["the second clause"], reason: "no window", status: "unverified", observed: "half seen" },
    keys: [...FIXED, "reason", "notExercised"],
  },
  {
    planned: { id: "R3", contract: "AC-3", reason: "planned reason" },
    entry: { status: "inapplicable", observed: "none applies" },
    keys: [...FIXED, "reason"],
  },
  // The one row that holds all four optional fields, so each pair keeps its order, notExercised last
  // included. The other rows leave notExercised out of every pair with carryForward and deferredTo.
  {
    planned: { id: "R4", contract: "AC-4" },
    entry: {
      notExercised: ["the third clause"],
      deferredTo: [TAKEN_BY],
      carryForward,
      reason: "carried and half seen",
      status: "unverified",
      observed: "partly seen",
    },
    keys: [...FIXED, "reason", "carryForward", "deferredTo", "notExercised"],
  },
];

test("lists every optional row field in one order, after the observed text", () => {
  const input = { tasks: [], plannedAcceptanceMatrix: ROWS.map((row) => row.planned) };
  const evidence = { tasks: [], rows: Object.fromEntries(ROWS.map((row) => [row.planned.id, row.entry])) };
  const request = { input, evidence, headSha: HEAD, carried: { text: "" }, previousHandoff: "", pendingCi: [] };

  const { text, errors } = render(request);

  assert.equal(errors, undefined);
  const built = text.split("\n").filter((line) => line.startsWith('{"id":'));
  assert.deepEqual(
    built.map((line) => Object.keys(JSON.parse(line.replace(TRAILING_COMMA, "")))),
    ROWS.map((row) => row.keys),
  );
  assert.equal(readHandoffMatrix(text).error, undefined);
});
