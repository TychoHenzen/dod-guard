import assert from "node:assert/strict";
import test from "node:test";
import { parkedRecords, renderParkedRecord } from "./parked-record.mjs";
import { refineRequests, renderRefineRequest } from "./refine-request-record.mjs";

const REASON = "#1053 removed the gate include list; drop scope item 1";
const RENDERED = ["## Refine again", "", "<!-- dod-guard-refine-again -->", "", `Reason: ${REASON}`].join("\n");

const byOwner = (comment) => ({ author_association: "OWNER", ...comment });

test("a rendered request is read back with its reason and comment id", () => {
  const body = renderRefineRequest({ reason: REASON });
  assert.equal(body, RENDERED);
  assert.deepEqual(refineRequests([byOwner({ id: 7, body })]), [{ commentId: 7, reason: REASON }]);
});

test("CRLF line endings are normalized before the request is read", () => {
  const body = RENDERED.replace(/\n/gu, "\r\n");
  assert.deepEqual(refineRequests([byOwner({ id: 8, body })]), [{ commentId: 8, reason: REASON }]);
});

test("a comment that only quotes the marker, or starts with another heading, is not a request", () => {
  const comments = [
    { id: 1, body: `Quoted:\n\n${RENDERED}` },
    { id: 2, body: "## Refine again\n\n<!-- dod-guard-refine-again --> more" },
    { id: 3, body: "## Refine again later\n\n<!-- dod-guard-refine-again -->" },
    { id: 4, body: "Please refine this again." },
    { id: 5, body: null },
  ];
  assert.deepEqual(refineRequests(comments.map(byOwner)), []);
});

test("a request without a Reason line still counts and reads not stated", () => {
  const body = "## Refine again\n\n<!-- dod-guard-refine-again -->";
  assert.deepEqual(refineRequests([byOwner({ id: 9, body })]), [{ commentId: 9, reason: "not stated" }]);
});

test("only an owner, member, or collaborator comment is a request", () => {
  const untrusted = ["CONTRIBUTOR", "FIRST_TIME_CONTRIBUTOR", "NONE", "", undefined, null].map(
    (authorAssociation, id) => ({ id: 100 + id, body: RENDERED, author_association: authorAssociation }),
  );
  const trusted = ["OWNER", "MEMBER", "COLLABORATOR"].map((authorAssociation, id) => ({
    id,
    body: RENDERED,
    author_association: authorAssociation,
  }));
  assert.deepEqual(
    refineRequests([...untrusted, ...trusted]).map(({ commentId }) => commentId),
    [0, 1, 2],
  );
  assert.deepEqual(refineRequests([{ id: 200, body: RENDERED }]), []);
  assert.deepEqual(refineRequests(undefined), []);
});

test("a parked record is not a request and a request does not park", () => {
  const parked = renderParkedRecord({ blocked: "b", unblocksWhen: "u" });
  assert.deepEqual(parkedRecords([byOwner({ id: 1, body: RENDERED })]), []);
  assert.deepEqual(refineRequests([byOwner({ id: 2, body: parked })]), []);
});
