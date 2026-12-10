import { dirname, join } from "node:path";
import process from "node:process";

export function npmCommand(args) {
  if (process.env.npm_execpath) {
    return { command: process.execPath, args: [process.env.npm_execpath, ...args], shell: false };
  }
  return { command: "npm", args, shell: process.platform === "win32" };
}

// npm ships npx-cli.js beside npm-cli.js, so a run under npm reaches npx without a Windows .cmd shim.
export function npxCommand(args) {
  if (process.env.npm_execpath) {
    return {
      command: process.execPath,
      args: [join(dirname(process.env.npm_execpath), "npx-cli.js"), ...args],
      shell: false,
    };
  }
  return { command: "npx", args, shell: process.platform === "win32" };
}
