// A repository where the default branch gained files after an issue branch started, and the runner for the restart CLI.
// biome-ignore-all lint/correctness/noNodejsModules: test support that drives git and the restart CLI
// biome-ignore-all lint/style/useNamingConvention: git defines the environment variable names the runner sets
import { spawnSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { commitAt, commitIndex, git, stageFiles } from "../../../../lib/harness/dated-repo.mjs";

const SCRIPT = fileURLToPath(new URL("../restart-branch.mjs", import.meta.url));
const BRANCH = "codex/645-shop-ordering";
const SHOP = "docs/SHOP_ORDERING.md";
const RESTART_DATE = "2026-03-01T00:00:00Z";
// The subject of the branch's one commit, which its task's step plans name on their Commit line.
const OLD_DESIGN = "feat: order the shop by the old design (#645)";
// A runner with no git identity configured, such as CI, still needs one to write the restart commit.
const IDENTITY = { name: "t", email: "t@example.com" };

// master holds the README, and the branch starts there. The branch adds the old design and its own SHOP_ORDERING.md.
// Then master adds a different SHOP_ORDERING.md and another file, as the default branch did on CardCleaner#481.
// origin/master points at master's new tip, and the branch is checked out.
function makeScenario(root) {
  git(root, ["symbolic-ref", "HEAD", "refs/heads/master"]);
  commitAt(root, "2026-01-01T00:00:00Z", { "README.md": "readme\n" });
  git(root, ["checkout", "-q", "-b", BRANCH]);
  stageFiles(root, { "src/old-design.txt": "old\n", [SHOP]: "branch text\n" });
  const oldTip = commitIndex(root, "2026-01-02T00:00:00Z", OLD_DESIGN);
  git(root, ["checkout", "-q", "master"]);
  const master = commitAt(root, "2026-01-03T00:00:00Z", {
    [SHOP]: "master text\n",
    "docs/DEPENDENCY_GATE.md": "gate\n",
    "README.md": "readme, newer\n",
  });
  git(root, ["update-ref", "refs/remotes/origin/master", master]);
  git(root, ["checkout", "-q", BRANCH]);
  return { oldTip, master };
}

// The exit status of a git command that may fail. A restart is judged by these statuses.
function exitCode(root, args) {
  return spawnSync("git", ["-C", root, ...args], { encoding: "utf8" }).status;
}

// Runs restart-branch.mjs with the flags given, and the restart commit dated after every comment the tests post.
function runCli(flags) {
  // biome-ignore lint/style/noProcessEnv: the CLI runs git, which reads the machine's environment plus these values.
  const inherited = process.env;
  const result = spawnSync(process.execPath, [SCRIPT, ...flags], {
    encoding: "utf8",
    env: {
      ...inherited,
      GIT_AUTHOR_DATE: RESTART_DATE,
      GIT_AUTHOR_EMAIL: IDENTITY.email,
      GIT_AUTHOR_NAME: IDENTITY.name,
      GIT_COMMITTER_DATE: RESTART_DATE,
      GIT_COMMITTER_EMAIL: IDENTITY.email,
      GIT_COMMITTER_NAME: IDENTITY.name,
      // The harness reads files with no line-ending conversion, so the restore must write them the same way.
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "core.autocrlf",
      GIT_CONFIG_VALUE_0: "false",
    },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

// The usual flags for the scenario. A flag in extra overrides the usual one of the same name.
function runRestart(root, extra = []) {
  return runCli([`--root=${root}`, "--issue=645", "--default=master", ...extra]);
}

export { BRANCH, exitCode, makeScenario, OLD_DESIGN, RESTART_DATE, runCli, runRestart, SHOP };
