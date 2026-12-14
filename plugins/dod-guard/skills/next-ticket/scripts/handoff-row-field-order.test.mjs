// Pins the order a built handoff lists the fields of each acceptance matrix row in,
// whatever order the evidence entry writes them.
import assert from "node:assert/strict";
import test from "node:test";
import { readHandoffMatrix } from "../../../lib/handoff-matrix.mjs";
import { render } from "./handoff-comment-render.mjs";

const SHA_LENGTH = 40;
// Any issue number serves, as a deferral is checked for shape only.
const TAKEN_BY = 1055;
const HEAD = "b".repeat(SHA_LENGTH);
const carryForward = { paths: ["lib/a.mjs"], fromHead: "a".repeat(SHA_LENGTH) };
const PLANNED = [
  { id: "R1", contract: "AC-1" },
  { id: "R2", contract: "AC-2" },
  { id: "R3", contract: "AC-3", reason: "planned reason" },
];
const ENTRIES = {
  R1: { deferredTo: [TAKEN_BY], carryForward, reason: "carried", status: "pass", observed: "seen" },
  R2: { notExercised: ["the second clause"], reason: "no window", status: "unverified", observed: "half seen" },
  R3: { status: "inapplicable", observed: "none applies" },
};

test("lists every optional row field in one order, after the observed text", () => {
  const input = { tasks: [], plannedAcceptanceMatrix: PLANNED };
  const evidence = { tasks: [], rows: ENTRIES };
  const request = { input, evidence, headSha: HEAD, carried: { text: "" }, previousHandoff: "", pendingCi: [] };

  const { text, errors } = render(request);

  assert.equal(errors, undefined);
  const rows = text.split("\n").filter((line) => line.startsWith('{"id":'));
  const keys = rows.map((line) => Object.keys(JSON.parse(line.replace(/,$/u, ""))));
  const fixed = ["id", "contract", "status", "observed"];
  assert.deepEqual(keys, [
    [...fixed, "reason", "carryForward", "deferredTo"],
    [...fixed, "reason", "notExercised"],
    [...fixed, "reason"],
  ]);
  assert.equal(readHandoffMatrix(text).error, undefined);
});
