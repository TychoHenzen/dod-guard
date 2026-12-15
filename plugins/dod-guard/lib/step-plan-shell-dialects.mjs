// What each shell reads in a line of a fenced block: which sign starts a comment, which sign escapes the next
// character, which quotes make a string, and which text it runs without it being written as a command. The tag
// of a fence names the shell. step-plan-shell.mjs splits a line with the patterns compiled here.

// A here-document or a redirect leads its own command, so the word after it is its target or delimiter.
const OPERATOR = String.raw`(?<operator>\d*(?:<<-|[<>]+)(?:&\d+)?|&&|\|\||[;&|()])`;
const COMMENT_LINE = String.raw`^\s*(?:::|@?[Rr][Ee][Mm](?!\S))`;
const REGEX_SIGNS = /[\\^$.*+?()[\]{}|/-]/gu;
const SINGLE_TEXT = "[^']*";

// An untagged fence counts as shell, and as bash: plans often leave the tag off their validation commands.
const SHELL_OF_TAG = new Map([
  ...["", "bash", "sh", "shell", "zsh", "console"].map((tag) => [tag, "posix"]),
  ...["powershell", "pwsh", "ps1"].map((tag) => [tag, "powershell"]),
  ...["cmd", "bat"].map((tag) => [tag, "cmd"]),
]);

// `any` is the permissive reading that step-plan-moves.mjs has always used: every comment sign counts, both
// quotes count, and it reads none of the text that a shell runs but a line does not write as a command.
const DEFAULTS = {
  single: true,
  quotedEscape: true,
  unescape: null,
  substitution: false,
  scripts: false,
  heredoc: false,
};
const SPECS = {
  posix: {
    comment: "#",
    escape: "\\",
    unescape: String.raw`["\\$\x60]`,
    substitution: true,
    scripts: true,
    heredoc: true,
  },
  powershell: { comment: "#", escape: "`", unescape: ".", substitution: true, scripts: true },
  cmd: { comment: COMMENT_LINE, escape: "^", single: false, quotedEscape: false, scripts: true },
  any: { comment: `#|${COMMENT_LINE}`, escape: "\\" },
};

const regexSource = (text) => text.replace(REGEX_SIGNS, String.raw`\$&`);

function only(condition, text) {
  if (condition) {
    return text;
  }
  return "";
}

// What a double-quoted string holds: a string has no escape in cmd, and the escape keeps a quote in elsewhere.
function stringBody(shell, sign) {
  if (shell.quotedEscape) {
    return `(?:${sign}.|[^"${sign}])*`;
  }
  return '[^"]*';
}

// One piece of a line: a comment; an operator or redirect; a word, its quoted spans and escaped pairs whole; or a
// quote still open at the end of the line. A word may hold a # of its own, so a comment starts only between words.
function compile(name, spec) {
  const shell = { ...DEFAULTS, ...spec, name };
  const sign = regexSource(shell.escape);
  const quotes = `"${only(shell.single, "'")}`;
  const body = stringBody(shell, sign);
  const single = only(shell.single, `|'${SINGLE_TEXT}'`);
  const plain = String.raw`[^\s;&|()<>${quotes}${sign}]`;
  const word = `(?<word>(?:"${body}"${single}|${sign}(?:.|$)|${plain})+)`;
  const pieces = [`(?<comment>(?:${shell.comment}).*)`, OPERATOR, word, String.raw`(?<quote>[${quotes}])[^\n]*`];
  const span = `"(?<double>${body})"${only(shell.single, `|'(?<single>${SINGLE_TEXT})'`)}`;
  return {
    ...shell,
    piece: new RegExp(pieces.join("|"), "gu"),
    span: new RegExp(span, "gu"),
    unescapes: shell.unescape && new RegExp(`${sign}(${shell.unescape})`, "gu"),
    substitutionStart: new RegExp(String.raw`(?<!${sign})\$\(`, "gu"),
  };
}

const SHELLS = Object.fromEntries(Object.entries(SPECS).map(([name, spec]) => [name, compile(name, spec)]));

// The shell a fence tag names, or undefined when the tag is not a shell's.
const shellOfTag = (tag) => SHELL_OF_TAG.get(tag);

export { SHELLS, shellOfTag };
