// A C# directive runs to its `//` comment or the line end. A quoted file name
// may hold a `//` of its own.
const CS_DIRECTIVE = /(#[^\S\n]*\w*)(?:"[^"\n]*"|(?!\/\/)[^\n])*/y;

// Only `#` and the keyword stay as code. Any other text of a directive could
// open a string or a block comment that hides the lines below. The keyword
// stays because the comment rules read a blank line as the end of the code
// under a comment.
export function tryDirective(src, i, lang) {
  if (lang !== "cs" || src[i] !== "#") return null;
  if (src.slice(src.lastIndexOf("\n", i) + 1, i).trim() !== "") return null;
  CS_DIRECTIVE.lastIndex = i;
  const [line, head] = CS_DIRECTIVE.exec(src);
  const text = head + " ".repeat(line.length - head.length);
  return { end: i + line.length, isComment: false, text };
}
