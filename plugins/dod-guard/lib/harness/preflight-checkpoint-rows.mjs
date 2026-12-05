// Builds a preflight checkpoint row at the head under test.
const HEAD = "abc1234";
const row = (context, state, headSha = HEAD) => ({
  context,
  provider: "github-actions",
  workflow: "ci.yml",
  runId: 1,
  ref: "codex/982",
  headSha,
  state,
});

export { HEAD, row };
