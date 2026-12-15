// The git add, commit or push that one line of a fenced shell block would run. The worker that runs a plan never
// commits, so the refinement proof refuses a plan that would. A comment, a string, and text that a command only
// writes to a file run nothing, so none of them counts: the line is split as the block's shell splits it.
import { commandsOf } from "./step-plan-shell.mjs";
import { programWords } from "./step-plan-shell-nested.mjs";

// A word break after the name keeps what the proof has always refused, such as git commit-tree.
const GIT_WRITE = /^(add|commit|push)\b/u;
// Where git starts a command: at the line start, after a separator, or in a subshell. The proof has never read
// a command after & or then, and this reading does not start to.
const COMMAND_START = new Set(["", "&&", "||", ";", "|", "("]);
const FOLDER_FLAG = "-C";

// The arguments of git without the -C <folder> pairs that come first.
function afterFolders(args) {
  if (args[0] === FOLDER_FLAG) {
    return afterFolders(args.slice(2));
  }
  return args;
}

// add, commit or push when the words run git for it, past the $ of a prompt, else "".
function writeOf(words) {
  const [program, ...args] = programWords({ words });
  const [subcommand = ""] = afterFolders(args);
  return (program === "git" && GIT_WRITE.exec(subcommand)?.[1]) || "";
}

// The first git write that the line runs, or "". `fence` is the block's { dialect, git }: the shell its tag
// names, and what this reader carries down the block's lines, an open quote or here-document.
function gitWriteOf(line, fence) {
  return (
    commandsOf(line, fence.git, fence.dialect)
      .filter(({ operator }) => COMMAND_START.has(operator))
      .map(({ words }) => writeOf(words))
      .find(Boolean) ?? ""
  );
}

export { gitWriteOf };
