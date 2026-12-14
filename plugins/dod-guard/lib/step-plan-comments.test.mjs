import assert from "node:assert/strict";
import test from "node:test";
import { headedBody } from "./comment-rules.mjs";
import { acceptedPlans, latest, taskOf } from "./step-plan-comments.mjs";
import { parseStepPlans } from "./step-plan-parse.mjs";

const plan = (id, task, when, extra = {}) => ({
  id,
  body: `## Step plan: ${task}\n\nFile: a.mjs\n`,
  created_at: when,
  user: { login: "me" },
  author_association: "NONE",
  ...extra,
});

test("accepts a plan by the author or by a trusted role and nothing else", () => {
  const stranger = { user: { login: "stranger" } };
  const comments = [
    plan(1, "task-1", "2026-01-01T00:00:00Z"),
    plan(2, "task-1", "2026-01-02T00:00:00Z", stranger),
    plan(3, "task-2", "2026-01-02T00:00:00Z", { ...stranger, author_association: "OWNER" }),
    { id: 4, body: "## Implementation handoff", user: { login: "me" } },
    { id: 5, body: "note\n## Step plan: task-3", user: { login: "me" } },
  ];
  for (const login of ["me", "ME"]) {
    assert.deepEqual(
      acceptedPlans(comments, login).map((comment) => comment.id),
      [1, 3],
    );
  }
});

test("reads the task id and picks the newest plan by creation time", () => {
  assert.equal(taskOf(plan(1, "task-7", "2026-01-01T00:00:00Z")), "task-7");
  const plans = [
    plan(1, "task-1", "2026-01-01T00:00:00Z"),
    plan(2, "task-1", "2026-01-03T00:00:00Z"),
    plan(3, "task-1", "2026-01-02T00:00:00Z"),
  ];
  assert.equal(latest(plans).id, 2);
  assert.equal(latest([]), undefined);
});

test("accepts only a heading the plan parser reads, so a comment's task id is the parsed one", () => {
  const headed = (id, heading) => ({ id, body: `${heading}\n\nFile: a.mjs\n`, user: { login: "me" } });
  const comments = [
    headed(1, "## Step plan: task-1"),
    headed(2, "## Step plan: task-1 (revised)"),
    headed(3, "## Step plan:task-1"),
    headed(4, "\n  ## Step plan: task-2  "),
    headed(5, "## Step plan:"),
  ];
  const accepted = acceptedPlans(comments, "me");

  assert.deepEqual(accepted.map(taskOf), ["task-1", "task-2"]);
  assert.deepEqual(
    accepted.map((comment) => parseStepPlans(headedBody(comment))[0].task),
    ["task-1", "task-2"],
  );
});
