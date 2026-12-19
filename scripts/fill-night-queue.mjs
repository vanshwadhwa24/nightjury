#!/usr/bin/env node
/**
 * Fill the night's queue once, before the start line, with issues that have never been attempted.
 *
 * The driver fills its own queue from SonarQube's open list, which still contains the issues last night attempted and
 * parked - so an untouched night could spend its first sessions re-picking work it has already done. This does the same
 * fill with one extra filter: an issue whose key appears in any run directory is left out. It runs before the start
 * line, and the night itself never calls it.
 *
 *   SONAR_PROJECT=vanshwadhwa24_validator.js TARGET_DIR=... TARGET_URL=... node scripts/fill-night-queue.mjs
 */
import { readFileSync, readdirSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
// Nothing here guesses a location. The lane's checkout is the operator's decision and is passed in, never defaulted
// to a world-writable path, so the queue cannot point a night at a directory someone else could have written first.
const PROJECT = process.env.SONAR_PROJECT ?? "vanshwadhwa24_validator.js";
const DIR = process.env.TARGET_DIR ?? "";
if (DIR === "") {
  console.error("TARGET_DIR is required: the lane's checkout path");
  process.exit(1);
}
const TARGET_URL = process.env.TARGET_URL ?? "https://github.com/vanshwadhwa24/validator.js.git";
const LIMIT = Number(process.env.QUEUE_LIMIT ?? 40);

const token = readFileSync(join(process.env.HOME ?? ".", ".nightjury", "sonar.token"), "utf8").trim();

const attempted = new Set();
const runsDir = join(ROOT, "runs");
for (const name of readdirSync(runsDir)) {
  if (!name.startsWith("run-")) continue;
  const statePath = join(runsDir, name, "state.json");
  if (!existsSync(statePath)) continue;
  try {
    const state = JSON.parse(readFileSync(statePath, "utf8"));
    for (const key of state?.workItem?.issueKeys ?? []) attempted.add(key);
  } catch {
    // a half-written run directory is not a reason to stop
  }
}

const query = new URL("https://sonarcloud.io/api/issues/search");
query.searchParams.set("componentKeys", PROJECT);
query.searchParams.set("resolved", "false");
query.searchParams.set("types", "CODE_SMELL,BUG,VULNERABILITY");
query.searchParams.set("ps", "200");
const response = await fetch(query, { headers: { Authorization: `Basic ${Buffer.from(`${token}:`).toString("base64")}` } });
if (!response.ok) {
  console.error(`sonarqube answered ${response.status}`);
  process.exit(1);
}
const body = await response.json();

// JavaScript source only. The project's open list also holds workflow files and package.json, and an item on those
// cannot pass the audit: .github/workflows/ci.yml is a protected file, so the surgeon's change is refused and the
// session spends its one item parking it (seen on 19 Dec, S6505 on ci.yml line 19).
const isSource = (path) =>
  path.endsWith(".js") &&
  !path.startsWith("test/") &&
  !path.includes("/test/") &&
  !path.startsWith("benchmarks/") &&
  !path.includes("node_modules");
const entries = [];
for (const issue of body.issues ?? []) {
  const file = String(issue.component ?? "").split(":").pop() ?? "";
  if (!isSource(file)) continue;
  if (attempted.has(issue.key)) continue;
  if (entries.some((entry) => entry.endsWith(`|${issue.key}`))) continue;
  entries.push(`${PROJECT}|${DIR}|${TARGET_URL}|1|${issue.key}`);
  if (entries.length >= LIMIT) break;
}

const statePath = join(ROOT, "state", "night-queue.json");
const state = {
  startedAt: new Date().toISOString(),
  deadline: new Date().toISOString(),
  sessions: 0,
  done: [],
  queue: entries,
};
writeFileSync(statePath, JSON.stringify(state, null, 2));
const safe = (value) => String(value).replace(/[^\w.:/@-]/g, "").slice(0, 120);
console.log(`filled ${entries.length} items from ${safe(PROJECT)}, ${attempted.size} keys attempted before, ${Number(body.total)} open`);
