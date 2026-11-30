import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { renderRefineRequest } from "../../../lib/refine-request-record.mjs";
import { fakeGh } from "../../goal-sdlc/scripts/harness/fake-gh-comments.mjs";
import { refineRequestIssue } from "./refine-request.mjs";

const T = { repository: "TychoHenzen/dod-guard", issue: 985 };
const REASON = "#1053 is delivered; drop scope item 1";
const REQUEST = { id: 77, body: renderRefineRequest({ reason: REASON }), author_association: "OWNER" };
const PLAIN = { id: 1, body: "plain remark", author_association: "OWNER" };
const SCRIPT = fileURLToPath(new URL("./refine-request.mjs", import.meta.url));
const GH_REFUSED = /HTTP 403/u;
const REASON_PROBLEM = /--reason must be one nonblank line/u;
const USAGE_LINE = /usage: refine-request\.mjs/u;

const callsWith = (gh, method) => gh.calls.filter((args) => args.includes(method));
const reasonsOf = (result) => result.requests.map(({ reason }) => reason);

test("request posts one refine request and the readback shows it", () => {
  const gh = fakeGh([PLAIN]);
  const result = refineRequestIssue({ ...T, action: "request", reason: REASON }, gh.run);

  assert.equal(result.ok, true);
  assert.equal(result.problem, null);
  assert.deepEqual(reasonsOf(result), [REASON]);
  const [post] = callsWith(gh, "POST");
  assert.deepEqual(post.slice(0, 4), ["api", "--method", "POST", "repos/TychoHenzen/dod-guard/issues/985/comments"]);
  assert.equal(post[5], `body=${renderRefineRequest({ reason: REASON })}`);
});

test("request writes nothing for a reason already there, and adds a new one", () => {
  const gh = fakeGh([REQUEST]);

  const again = refineRequestIssue({ ...T, action: "request", reason: REASON }, gh.run);
  assert.equal(again.ok, true);
  assert.equal(callsWith(gh, "POST").length, 0);

  const added = refineRequestIssue({ ...T, action: "request", reason: "another" }, gh.run);
  assert.equal(added.ok, true);
  assert.equal(callsWith(gh, "POST").length, 1);
  assert.deepEqual(reasonsOf(added), [REASON, "another"]);
});

test("list reads the requests and writes nothing", () => {
  const gh = fakeGh([REQUEST, PLAIN]);
  const result = refineRequestIssue({ ...T, action: "list" }, gh.run);

  assert.deepEqual(result.requests, [{ commentId: 77, reason: REASON }]);
  assert.equal(gh.calls.length, 1);
});

test("clear deletes only the named requests", () => {
  const gh = fakeGh([PLAIN, REQUEST, { ...REQUEST, id: 78 }]);
  const result = refineRequestIssue({ ...T, action: "clear", comments: [77] }, gh.run);

  assert.equal(result.ok, true);
  assert.deepEqual(
    gh.comments.map(({ id }) => id),
    [1, 78],
  );
  assert.deepEqual(
    callsWith(gh, "DELETE").map((args) => args.at(-1)),
    ["repos/TychoHenzen/dod-guard/issues/comments/77"],
  );
  assert.deepEqual(
    result.requests.map(({ commentId }) => commentId),
    [78],
  );
});

test("clear never deletes a comment that is not a request, and a rerun writes nothing", () => {
  const gh = fakeGh([PLAIN]);
  const result = refineRequestIssue({ ...T, action: "clear", comments: [1, 77] }, gh.run);

  assert.equal(result.ok, true);
  assert.equal(callsWith(gh, "DELETE").length, 0);
  assert.deepEqual(
    gh.comments.map(({ id }) => id),
    [1],
  );
});

test("a write missing from the readback is not success", () => {
  const lostPost = fakeGh([], { dropWrites: true });
  const request = refineRequestIssue({ ...T, action: "request", reason: REASON }, lostPost.run);
  assert.equal(request.ok, false);
  assert.equal(request.problem, "readback does not show a refine request with that reason on issue #985");

  const lostDelete = fakeGh([REQUEST], { dropWrites: true });
  const clear = refineRequestIssue({ ...T, action: "clear", comments: [77] }, lostDelete.run);
  assert.equal(clear.ok, false);
  assert.equal(clear.problem, "readback does not show the named refine requests cleared on issue #985");
});

test("a failing gh call is thrown", () => {
  const run = () => ({ status: 1, stdout: "", stderr: "HTTP 403" });
  assert.throws(() => refineRequestIssue({ ...T, action: "list" }, run), GH_REFUSED);
});

test("the command exits 2 on bad arguments and never calls gh", () => {
  const result = spawnSync(process.execPath, [SCRIPT, "--action=request", "--repository=a/b", "--issue=5"], {
    encoding: "utf8",
  });

  assert.equal(result.status, 2);
  assert.match(result.stderr, REASON_PROBLEM);
  assert.match(result.stderr, USAGE_LINE);
});
