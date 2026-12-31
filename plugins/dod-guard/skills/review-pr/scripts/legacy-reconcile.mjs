#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import process from "node:process";
import { parseArgs } from "../../../lib/args.mjs";
import { readJsonFile } from "../../../lib/read-text.mjs";
import { planLegacyReconciliation } from "./lib/legacy-reconciliation-plan.mjs";
import { reviewCoverage } from "./lib/review-coverage.mjs";

const flags = ["reviews", "comments", "archived-payload", "reconstructed-payload", "out"];
const args = parseArgs(process.argv.slice(2));
if (Object.keys(args).length !== flags.length || !flags.every((key) => args[key] && args[key] !== "true")) {
  process.stderr.write(
    "Usage: legacy-reconcile.mjs --reviews=<json> --comments=<json> " +
      "--archived-payload=<json> --reconstructed-payload=<json> --out=<json>\n",
  );
  process.exit(3);
}
const reviews = readJsonFile(args.reviews).flat();
const comments = readJsonFile(args.comments).flat();
const contract = reviewCoverage(reviews);
if (contract.state !== "verify-legacy-reconciled") {
  process.stdout.write(JSON.stringify({ state: "blocked", reason: "No uniquely recoverable original legacy review." }));
  process.exit(1);
}
const review = reviews.find((entry) => entry.id === contract.reviewId);
const plan = planLegacyReconciliation(contract, {
  review,
  roots: comments,
  oldPayload: readJsonFile(args["archived-payload"]),
  allPayload: readJsonFile(args["reconstructed-payload"]),
});
process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
if (plan.state !== "planned") process.exit(1);
writeFileSync(args.out, `${JSON.stringify(plan.posts, null, 2)}\n`);
