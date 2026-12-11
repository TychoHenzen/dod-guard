#!/usr/bin/env node
// Runs the closure snapshot's pre-read (snapshot-preread.mjs) as a process of its own and prints what
// it confirmed as one JSON object. The snapshot is built by synchronous reads, so its command starts
// this one, waits for it, and then reads what it left in the store (snapshot-preread-run.mjs).
// usage: snapshot-preread-cli.mjs --directory=<store folder> --repository=<owner/name>
import process from "node:process";
import { parseArgs } from "../../../../lib/args.mjs";
import { etagStore } from "./snapshot-etag-store.mjs";
import { preread } from "./snapshot-preread.mjs";
import { readUrls } from "./snapshot-preread-urls.mjs";

const { directory, repository } = parseArgs(process.argv.slice(2)) ?? {};
if (directory && repository) {
  const result = await preread({ store: etagStore(directory), urls: readUrls(directory, repository) });
  process.stdout.write(JSON.stringify(result));
} else {
  process.exitCode = 2;
}
