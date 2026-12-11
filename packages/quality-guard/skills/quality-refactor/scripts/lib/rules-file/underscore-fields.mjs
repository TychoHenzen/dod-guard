// ASSUMPTION: C# names a private or protected field `_camelCase`, so a bare
// `_name` that the method does not declare belongs to its type or to a base
// class. A discard (`_`, `__`) holds no letter and so never matches.
const NAME = String.raw`_+[A-Za-z]\w*`;
const UNDERSCORE_NAME = new RegExp(`^${NAME}$`);
const BARE_USE = new RegExp(String.raw`(?<![.:\w$@])${NAME}`, "g");

// Words that lead into an expression, so the name after one is a use:
// `return _x`, `out _x`, `in _items`. A declaration has a type or `var`
// before the name instead.
const EXPRESSION_WORDS = new Set([
  "return",
  "throw",
  "await",
  "in",
  "is",
  "as",
  "not",
  "and",
  "or",
  "else",
  "do",
  "case",
  "when",
  "out",
  "ref",
  "goto",
  "where",
  "select",
  "orderby",
  "by",
  "group",
  "on",
  "equals",
  "ascending",
  "descending",
]);

// Each pattern finds a name that a type, `var` or a lambda arrow declares.
// A gap is a space or tab only, so a name on the next line stays a use.
// The generic form has no `(`, `;` or `=`, so `a < b && c > _x` is no type.
const DECLARATIONS = [
  new RegExp(String.raw`\b(?<word>\w+)[ \t]+(?<name>${NAME})\b`, "g"),
  new RegExp(
    String.raw`\w[ \t]*<[\w.,\s<>?\[\]]*>\??[ \t]+(?<name>${NAME})\b`,
    "g",
  ),
  new RegExp(String.raw`\]\??[ \t]+(?<name>${NAME})\b`, "g"),
  new RegExp(String.raw`(?<![.\w$])(?<name>${NAME})\s*=>`, "g"),
];

// `(_a, _b) => ...` and `var (_a, _b) = ...` list names with no type.
const NAME_LISTS = [/\(([^()]*)\)\s*=>/g, /\bvar\s*\(([^()]*)\)/g];

function listedNames(body, pattern) {
  return [...body.matchAll(pattern)].flatMap((match) =>
    match[1]
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => UNDERSCORE_NAME.test(entry)),
  );
}

function declaredByShape(body, pattern) {
  return [...body.matchAll(pattern)]
    .filter((match) => !EXPRESSION_WORDS.has(match.groups.word))
    .map((match) => match.groups.name);
}

function parameterName(param) {
  const [declared] = param.split("=");
  return declared.match(new RegExp(`(${NAME})\\s*$`))?.[1];
}

/** Underscore names the method brings in itself: parameters and locals. */
function declaredNames(fn) {
  return new Set([
    ...fn.params.map(parameterName).filter(Boolean),
    ...DECLARATIONS.flatMap((pattern) => declaredByShape(fn.body, pattern)),
    ...NAME_LISTS.flatMap((pattern) => listedNames(fn.body, pattern)),
  ]);
}

/**
 * Bare `_name` uses in the body and in string interpolations that the method
 * does not declare. A name after a dot belongs to another object.
 */
export function undeclaredFieldUses(fn, interpolations) {
  const declared = declaredNames(fn);
  const used = [
    ...[...fn.body.matchAll(BARE_USE)].map((match) => match[0]),
    ...interpolations
      .map((id) => id.name)
      .filter((name) => UNDERSCORE_NAME.test(name)),
  ];
  return used.filter((name) => !declared.has(name));
}
