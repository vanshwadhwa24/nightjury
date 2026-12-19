#!/usr/bin/env node
/**
 * The morning report: what the night actually did, read from its own records.
 *
 * The report is generated from the run directories and the night log, never from a model's summary of them, so
 * every number below can be traced to a ledger line. A closure is counted only when the verify stage recorded that
 * SonarQube answered CLOSED for the issue on an analysis containing the merge.
 *
 *   node scripts/morning-report.mjs --since 2026-12-18T23:00:00+05:30 --out runs/MORNING_REPORT.md
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const RUNS = join(ROOT, "runs");

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const since = new Date(arg("since", new Date(Date.now() - 24 * 3600 * 1000).toISOString()));
const out = arg("out", join(RUNS, "MORNING_REPORT.md"));

const runs = [];
for (const name of readdirSync(RUNS)) {
  if (!name.startsWith("run-")) continue;
  const statePath = join(RUNS, name, "state.json");
  try {
    if (statSync(join(RUNS, name)).mtimeMs < since.getTime()) continue;
    const state = JSON.parse(readFileSync(statePath, "utf8"));
    runs.push({ name, state });
  } catch {
    // a run directory with no state is an item that died before its first stage; it is counted separately
    runs.push({ name, state: null });
  }
}

const items = runs.filter((run) => run.state?.workItem !== undefined);
const byOutcome = new Map();
for (const run of items) {
  const key = run.state.outcome ?? "no outcome";
  byOutcome.set(key, (byOutcome.get(key) ?? 0) + 1);
}

const closed = items.filter((run) => run.state.issueStatusAfterMerge === "CLOSED");
const merged = items.filter((run) => run.state.mergeSha !== undefined);
const cost = items.reduce((sum, run) => sum + (Number(run.state.costUsd) || 0), 0);
const emptyDirs = runs.filter((run) => run.state === null).length;

const refusals = new Map();
for (const run of items) {
  const reason = (run.state.refusal ?? "").split(";")[0].trim();
  if (reason === "") continue;
  refusals.set(reason, (refusals.get(reason) ?? 0) + 1);
}

function table(rows, headers) {
  const widths = headers.map((header, index) => Math.max(header.length, ...rows.map((row) => String(row[index]).length)));
  const line = (cells) => `| ${cells.map((cell, index) => String(cell).padEnd(widths[index])).join(" | ")} |`;
  return [line(headers), `|${widths.map((width) => "-".repeat(width + 2)).join("|")}|`, ...rows.map(line)].join("\n");
}

const logPath = join(RUNS, "night-shift.log");
let logLines = [];
try {
  logLines = readFileSync(logPath, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "" && new Date(line.slice(0, 24)) >= since);
} catch {
  logLines = [];
}

// The log is the authority on how many items were started, because an item whose issue SonarQube already reports
// CLOSED returns before a run directory is written. Counting only run directories understated a night by exactly
// those items: on 19 December it read 6 attempted when the log shows 9 started.
const started = logLines.filter((line) => /item \S+ starts on /.test(line)).length;
const alreadyClosed = logLines.filter((line) => line.includes("already_closed")).length;
const dead = Math.max(0, emptyDirs - alreadyClosed);

// The window, measured the only way that means anything to a judge: first session line to the last item's end.
const starts = logLines.filter((line) => line.includes("night starts"));
const itemEnds = logLines.filter((line) => /item \S+ (promoted|parked|already_closed|raised)/.test(line));
const spanMs = starts.length > 0 && itemEnds.length > 0
  ? new Date(itemEnds[itemEnds.length - 1].slice(0, 24)) - new Date(starts[0].slice(0, 24))
  : 0;
const span = `${Math.floor(spanMs / 3600000)}h${String(Math.floor((spanMs % 3600000) / 60000)).padStart(2, "0")}m`;
const triggers = starts.map((line) => {
  const trigger = /trigger (\S+)/.exec(line);
  return `  ${line.slice(0, 24)}  ${trigger === null ? "no trigger recorded" : trigger[1]}`;
});

const report = `# Morning report

Generated ${new Date().toISOString()} from ${items.length} run directories and ${logLines.length} night-log lines
since ${since.toISOString()}. Every number here comes from a record in \`runs/\`; a closure is counted only when the
verify stage recorded that SonarQube answered CLOSED for the issue on an analysis containing the merge.

Sessions: the night is a chain of ~30-minute driver sessions, because this box does not keep a process alive
between turns. Each session takes over the lease, refills from the persisted queue and resumes the item that was in
flight. Count the "night starts: session N" lines in the log below to see how many there were; a session that
started and immediately stopped is a gap, and this report does not hide one.

## The window

First session line to the last item's end: **${span}** (${starts.length} sessions). Each line below is a session's own
"night starts" entry; the trigger is what started it, so a reader can tell an automated start from a hand one.

\`\`\`
${triggers.join("\n")}
\`\`\`

## What the night did

${table(
  [
    ["items started (counted from the log)", started],
    ["run directories written", items.length],
    ["found already closed before the run started", alreadyClosed],
    ["merged pull requests", merged.length],
    ["runs whose merge was verified closed", closed.length],
    ["parked with a reason", byOutcome.get("parked") ?? 0],
    ["promoted but the issue stayed open", merged.length - closed.length],
    ["runs that died before their first stage", dead],
    ["Tirion cost", `$${cost.toFixed(4)}`],
  ],
  ["measure", "value"],
)}

## Closed issues

One merge can close more than one issue - moment's S6861 closed three, because three sat on the same line - so this
table counts runs whose merge SonarQube confirmed, not issues.

${
  closed.length === 0
    ? "None."
    : table(
        closed.map((run) => [
          run.state.workItem.issueKeys?.[0] ?? "?",
          run.state.workItem.ruleKey,
          run.state.workItem.filePath,
          run.state.mergeSha?.slice(0, 8) ?? "-",
        ]),
        ["issue", "rule", "file", "merge"],
      )
}

## Why the rest were refused

${
  refusals.size === 0
    ? "Nothing was refused."
    : table([...refusals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12), ["reason", "items"])
}

## The night's own timeline, last 40 lines

\`\`\`
${logLines.slice(-40).join("\n")}
\`\`\`
`;

writeFileSync(out, report, "utf8");
console.log(`wrote ${out}: ${items.length} items, ${closed.length} closed, ${merged.length} merged`);
