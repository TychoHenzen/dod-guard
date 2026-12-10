// Reads the arguments of one gh call that the fake GitHub receives, and shapes its reply.

function ok(value) {
  return { status: 0, stderr: "", stdout: value === undefined ? "" : JSON.stringify(value) };
}

function argValue(args, prefix) {
  return args.find((value) => String(value).startsWith(prefix))?.slice(prefix.length);
}

function methodOf(args) {
  return args.includes("--method") ? args[args.indexOf("--method") + 1] : "GET";
}

function mutating(args) {
  return methodOf(args) !== "GET";
}

export { argValue, methodOf, mutating, ok };
