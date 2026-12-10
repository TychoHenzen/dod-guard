#!/usr/bin/env node
// biome-ignore-all lint/correctness/noNodejsModules: This CLI runs under Node.js.
// Classifies the branch that next-ticket's "Resume" finds, from the issue's comments and the tip with the newest work.
//   live-handoff:  the newest handoff by the author names the tip, and the post-push proof passes on it or reports
//                  only failing or unproven rows, so submit-draft-pr owns the issue.
//   stale-handoff: the newest handoff by the author names the tip, but the post-push proof reports a line that names
//                  a planned row or a row bound to another head, so next-ticket rebuilds it at the tip. The output
//                  adds the proof's lines as `remainder`.
//   superseded:    a step plan was replaced after the tip for a task the branch holds a commit for, and the new
//                  plan's Base line does not name the tip, so the design moved on.
//   resumable:     anything else; the work continues on the branch.
//
// Usage: node resume-state.mjs --comments-file=<comments.json> --body-file=<issue-body.md> --author=<login>
//   --root=<dir> --default=<branch> --tip=<sha> --tip-date=<iso> --ahead=<n> [--children=<children.json>]
//   [--local-tip=<sha> --local-tip-date=<iso> --local-ahead=<n> --unpushed=<n> --behind=<n>]
// --comments-file holds `gh api --paginate --slurp repos/<owner>/<repo>/issues/<n>/comments` (pages) or one plain
// array. --body-file holds the issue body and --children the linked functional-slice children, as the post-push proof
// of handoff-proof.mjs reads them. --root is the repository checkout and --default the default branch: the command
// reads from that checkout the tip's commits since origin/<default> and its newest restart, only when a replaced plan
// could restart the branch.
// --tip, --tip-date and --ahead describe origin/<branch>: its sha, its committer date, and the commit count of
// origin/<default>..origin/<branch>. The --local-* flags describe the local branch the same way, --unpushed counts
// origin/<branch>..<branch> and --behind counts <branch>..origin/<branch>; pass all five or none. A local branch
// ahead of its origin is the tip classified. A diverged branch is an error.
// stdout is one JSON line {"state","reason"}, plus "remainder" for stale-handoff. Exit status: 0 classified, 2 usage
// error, unreadable comments or body, a diverged branch, or a failed git read.
import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { readChildren, readText } from "./handoff-proof-cli.mjs";
import { PROOFS } from "./handoff-proof-runs.mjs";
import { classify } from "./resume-state-classify.mjs";
import { branchSubjects } from "./resume-state-git.mjs";
import { optionsOf, USAGE, workTip } from "./resume-state-options.mjs";

function readComments(file) {
  const comments = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(comments)) {
    throw new Error("--comments-file must hold a JSON array");
  }
  return comments.flat(1);
}

// The proof runs at the full tip, as submit-draft-pr runs it at the pushed head, so a handoff that names the tip by a
// shorter SHA is stale there too.
function handoffProver(options, tip) {
  const body = readText(options["body-file"], "body-file");
  const children = readChildren(options.children);
  return (handoff) => PROOFS["post-push"]({ body, handoff, headSha: tip, children });
}

function runCli(argv, { stdout = process.stdout, stderr = process.stderr } = {}) {
  try {
    const parsed = optionsOf(argv);
    const tip = workTip(parsed);
    const { options } = parsed;
    const comments = readComments(options["comments-file"]);
    const proveHandoff = handoffProver(options, tip.tip);
    const subjects = () => branchSubjects({ root: options.root, defaultBranch: options.default, tip: tip.tip });
    const result = classify({ comments, login: options.author, ...tip, branchSubjects: subjects, proveHandoff });
    stdout.write(`${JSON.stringify(result)}\n`);
    return 0;
  } catch (error) {
    stderr.write(`${error.message}\n${USAGE}`);
    return 2;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runCli(process.argv.slice(2));
}

export { runCli };
