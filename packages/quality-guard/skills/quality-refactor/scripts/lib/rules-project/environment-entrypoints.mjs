import { join } from "node:path";

const BUILD_SYSTEM = /\[build-system\]/;
const DOTNET_PROJECT = /\.csproj$/i;
const DOTNET_SOLUTION = /\.sln$/i;
const PYTEST_CONFIGURATION = /\[tool\.pytest(?:\.|\])/i;

// The view leaves out a root file git ignores, which a fresh checkout lacks.
function read(view, name) {
  return view.read(join(view.root, name));
}

function packageJson(view) {
  const text = read(view, "package.json");
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function rootFiles(view) {
  return view
    .list(view.root)
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();
}

function command(value, name) {
  return typeof value === "string" && value.trim() !== "" ? name : null;
}

function nodeEntrypoints(view) {
  const node = packageJson(view);
  if (node === null) return [];
  const scripts = node.scripts ?? {};
  return [
    {
      file: "package.json",
      build: command(scripts.build, "npm run build"),
      test: command(scripts.test, "npm test"),
    },
  ];
}

function cargoEntrypoints(view) {
  return rootFiles(view).includes("Cargo.toml")
    ? [{ file: "Cargo.toml", build: "cargo build", test: "cargo test" }]
    : [];
}

function dotnetEntrypoints(view) {
  const files = rootFiles(view);
  const solutions = files.filter((name) => DOTNET_SOLUTION.test(name));
  if (solutions.length === 1) return [dotnetCommand(solutions[0])];
  if (solutions.length > 1)
    return [ambiguousDotnet(solutions[0], "solution", solutions)];
  const projects = files.filter((name) => DOTNET_PROJECT.test(name));
  if (projects.length === 1) return [dotnetCommand(projects[0])];
  if (projects.length > 1)
    return [ambiguousDotnet(projects[0], "project", projects)];
  return [];
}

const dotnetCommand = (file) => {
  const build = `dotnet build ${file}`;
  const test = `dotnet test ${file}`;
  return { file, build, test };
};
const ambiguousDotnet = (file, kind, files) => ({
  file,
  build: null,
  test: null,
  reason: `multiple root .NET ${kind} files (${files.join(", ")})`,
});

function pythonEntrypoints(view) {
  const python = read(view, "pyproject.toml");
  if (python === null) return [];
  const build = BUILD_SYSTEM.test(python) ? "python -m build" : null;
  const test = PYTEST_CONFIGURATION.test(python) ? "python -m pytest" : null;
  return [{ file: "pyproject.toml", build, test }];
}

export function rootEntrypoints(view) {
  return [
    ...nodeEntrypoints(view),
    ...cargoEntrypoints(view),
    ...dotnetEntrypoints(view),
    ...pythonEntrypoints(view),
  ];
}
