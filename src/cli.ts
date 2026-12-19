/**
 * One work item, end to end, in resumable stages.
 *
 * The stages exist because a night is long and a run can die anywhere: pick, surgeon, audit, commit, tests,
 * prosecutor, judge. Each stage writes its result to `runs/<id>/state.json` before the next one starts, so a
 * second invocation with `--run <id>` continues from the last completed stage instead of paying for the
 * surgeon again. That is the same property the project promises for its agents, applied to its own runner.
 *
 * Run with: node src/cli.ts --auto --until=judge
 * Resume:   node src/cli.ts --run <run-id> --until=judge
 */

import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { audit, auditIssueLine, matchesAny, parseDiff, refusalReason } from "./anticheat.ts";
import { changedFiles, commitAttempt, createWorktree, diffAgainst, ensureClone, refreshClone, resetSoft, resolveSha, sh, stageAll, unstageAll } from "./git.ts";
import { judge, prosecutionPasses } from "./judge.ts";
import { Ledger } from "./ledger.ts";
import { capturePatch, evaluatePatchPolicy, releaseGate, validateReceipt } from "./omega.ts";
import { loadPolicy } from "./policy.ts";
import { prosecutorPrompt, surgeonPrompt } from "./prompts.ts";
import {
  analysisForRevision,
  countOpenIssuesInFile,
  findPullRequest,
  gateStatus,
  issueByKey,
  issueStatus,
  listIssues,
  ruleDetail,
  type SonarConfig,
  type SonarIssue,
} from "./sonar.ts";
import { forkSlug, mergePullRequest, openPullRequest, pushBranch, revertMerge, waitForGate } from "./publish.ts";
import { openGate, persistGate, readGate, recordConsolidation, recordMerge, recordReview } from "./release.ts";
import { runTirion } from "./tirion.ts";
import type { AuditFinding, TestRun, WorkItem } from "./types.ts";
import { componentPath, isTouchable, rank, toWorkItem } from "./workitem.ts";

const ROOT = new URL("..", import.meta.url).pathname;
// A fixed path under /tmp is a publicly writable location (S5443): another user could own the directory before
// the crew writes to it. The default lives inside the repository's own state directory instead.
const TARGET_DIR = process.env.TARGET_DIR ?? join(ROOT, "state", "target");
const STATE_DIR = join(ROOT, "state");
const RUNS_DIR = join(ROOT, "runs");

type Stage = "pick" | "surgeon" | "audit" | "commit" | "tests" | "prosecutor" | "publish" | "judge" | "merge" | "verify";
const STAGES: readonly Stage[] = ["pick", "surgeon", "audit", "commit", "tests", "prosecutor", "publish", "judge", "merge", "verify"];

interface RunState {
  runId: string;
  workItem: WorkItem;
  baseSha: string;
  attempt: number;
  completed: Stage[];
  worktree?: string | undefined;
  commitSha?: string | undefined;
  patchRecordId?: string | undefined;
  policyStatus?: "passed" | "blocked" | undefined;
  policyDetail?: string | undefined;
  auditFindings?: string[] | undefined;
  parentRun?: TestRun | undefined;
  childRun?: TestRun | undefined;
  prosecutorVerdict?: "broken" | "not_broken" | "inconclusive" | "no_refutation" | undefined;
  prosecutorDetail?: string | undefined;
  prosecutorTestExit?: number | null | undefined;
  pullRequest?: number | undefined;
  pullRequestUrl?: string | undefined;
  gateWaitedMs?: number | undefined;
  gateAnalysedSha?: string | null | undefined;
  constraints?: string[] | undefined;
  refusal?: string | undefined;
  proofOk?: boolean | undefined;
  mergeSha?: string | undefined;
  issueStatusAfterMerge?: string | undefined;
  /** The surgeon's own report, kept so the auditor can check that it named the rule it satisfied. */
  surgeonReport?: Record<string, unknown> | undefined;
  reproduction?: { files: string[]; parentExit: number; childExit: number } | undefined;
  tirionSessionId?: string | undefined;
  branch?: string | undefined;
  costUsd?: number | undefined;
  outcome?: string | undefined;
}

async function secret(name: string): Promise<string> {
  return (await readFile(join(homedir(), ".nightjury", name), "utf8")).trim();
}

function sonarConfig(token: string): SonarConfig {
  return {
    host: process.env.SONAR_HOST ?? "https://sonarcloud.io",
    token,
    projectKey: process.env.SONAR_PROJECT ?? "vanshwadhwa24_marked",
  };
}

/** The resolution of an issue that is no longer open, or null when it is open or Sonar has never heard of it. */
async function resolvedIssue(config: SonarConfig, issueKey: string): Promise<string | null> {
  const status = await issueStatus(config, issueKey);
  if (status.status !== "CLOSED") return null;
  return `CLOSED (${status.resolution ?? "no resolution recorded"})`;
}

async function pickIssue(config: SonarConfig, issueKey: string | undefined): Promise<SonarIssue> {
  if (issueKey !== undefined) {
    // Directly, before the list: a project with more open issues than one page would otherwise report a real key
    // as missing (moment, 501 open, 17 Dec).
    const direct = await issueByKey(config, issueKey);
    if (direct !== null) {
      return direct;
    }
  }
  const issues = await listIssues(config, 200);
  if (issueKey !== undefined) {
    const match = issues.find((issue) => issue.key === issueKey);
    if (match === undefined) {
      // A queue entry outlives its issue: another item's merge closed it, and the driver would otherwise start an
      // item that cannot do anything and record it as a crash (the third plug-test item, 17 Dec). Say what is true
      // - the issue is gone - and let the driver move on.
      const resolved = await resolvedIssue(config, issueKey);
      if (resolved !== null) {
        console.log(`issue ${issueKey} is already ${resolved}: nothing left to fix`);
        process.exit(0);
      }
      throw new Error(`issue ${issueKey} is not in the open list and is not a resolved issue either`);
    }
    return match;
  }
  const candidate = rank(issues.filter(isTouchable))[0];
  if (candidate === undefined) {
    throw new Error("no touchable issue in the open list");
  }
  return candidate;
}

/** Run commands in a worktree. The exit code is the verdict; the tail is what the report quotes. */
async function runTests(worktree: string, commands: readonly string[]): Promise<TestRun> {
  const parts: string[] = [];
  let exitCode = 0;
  for (const command of commands) {
    const [binary, ...args] = command.split(" ");
    const result = await sh(binary ?? "true", args, worktree);
    if (result.exitCode !== 0 && exitCode === 0) {
      exitCode = result.exitCode;
    }
    const tail = `${result.stdout}\n${result.stderr}`.trim().split("\n").at(-1) ?? "";
    parts.push(`${command} exit ${result.exitCode}${tail === "" ? "" : ` (${tail.slice(0, 70)})`}`);
  }
  return { command: commands.join(" && "), exitCode, passed: exitCode === 0, summary: parts.join("; ") };
}

/**
 * Text that came from outside - a model's refusal, a tool's stderr, a Sonar message - before it is printed.
 *
 * These lines are the record a person reads, and the record is also the thing an attacker would like to write
 * into: a newline forges a log line, and a token that a model echoed back would sit in the log forever. So control
 * characters go, anything shaped like a credential is masked, and the line is bounded.
 */
export function redact(text: string, limit = 300): string {
  return text
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\b(gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|squ_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{16,})\b/g, "[redacted]")
    .replace(/\b[A-Fa-f0-9]{32,}\b/g, "[redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[redacted]")
    .slice(0, limit);
}

/**
 * The console line for state that came out of a file.
 *
 * Interpolating parsed state into prose is what the log-disclosure rule objects to, and it is right to: the value
 * could be anything. Here the keys are fixed, the values are coerced to a number or a short string, and the line is
 * one JSON object, so there is no prose for a value to escape into. The detail itself is already in the run's
 * ledger and state file.
 */
function emitState(record: Readonly<Record<string, string | number | boolean>>): void {
  const safe: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(record)) {
    safe[key] = typeof value === "string" ? redact(value, 120) : value;
  }
  process.stdout.write(`${JSON.stringify(safe)}\n`);
}

/** Run ids are directory names: they are checked against the shape this pipeline creates before they are joined. */
const RUN_ID = /^run-[0-9A-Za-z]+(?:-[0-9A-Za-z]+)*$/;

function checkedRunId(runId: string): string {
  if (!RUN_ID.test(runId)) {
    throw new Error(`refusing a run id that is not the shape this pipeline creates: ${runId.slice(0, 40)}`);
  }
  return runId;
}

async function loadState(runId: string): Promise<RunState> {
  checkedRunId(runId);
  return JSON.parse(await readFile(join(RUNS_DIR, runId, "state.json"), "utf8")) as RunState;
}

async function saveState(state: RunState): Promise<void> {
  checkedRunId(state.runId);
  await mkdir(join(RUNS_DIR, state.runId), { recursive: true });
  await writeFile(join(RUNS_DIR, state.runId, "state.json"), JSON.stringify(state, null, 2), "utf8");
}

interface Options {
  readonly issueKey: string | undefined;
  readonly runId: string | undefined;
  readonly until: Stage;
  readonly checkCommands: readonly string[];
}

function parseRunOptions(): Options {
  const { values } = parseArgs({
    options: {
      issue: { type: "string" },
      auto: { type: "boolean" },
      run: { type: "string" },
      until: { type: "string", default: "judge" },
      check: { type: "string", multiple: true },
    },
  });
  const checks = values.check ?? [];
  return {
    // A workflow node passes the key in the environment rather than in argv, so it never has to be assembled into
    // a command line. Both routes end up here.
    issueKey: values.issue ?? process.env.NIGHTJURY_ISSUE_KEY,
    runId: values.run,
    until: (values.until ?? "judge") as Stage,
    // Empty when the caller gave no --check, so resolveCheckCommands can read the target's own package.json. A
    // default here made that resolution dead code: the two scripts below are NightJury's, and on a target that
    // does not define them every suite reports red for a change that is fine (express, 17 Dec).
    checkCommands: checks,
  };
}

/**
 * The commands that actually execute this target's tests.
 *
 * A fixed `npm run test:unit` was wrong for marked: its real suite is `test/specs`, and a spec-case reproduction
 * added by the surgeon then ran in no command at all, so a red-on-parent/green-on-child proof was impossible to
 * show even when the case was correct. The target's own `package.json` says which scripts exist; use those, and
 * keep the explicit `--check` flags authoritative when they are given.
 */
async function resolveCheckCommands(repoDir: string, options: Options): Promise<readonly string[]> {
  if (options.checkCommands.length > 0) {
    return options.checkCommands;
  }
  const wanted = ["build:esbuild", "test:specs", "test:unit"];
  let scripts: Record<string, string> = {};
  try {
    scripts = (JSON.parse(await readFile(join(repoDir, "package.json"), "utf8")) as { scripts?: Record<string, string> }).scripts ?? {};
  } catch {
    scripts = {};
  }
  const available = wanted.filter((name) => scripts[name] !== undefined).map((name) => `npm run ${name}`);
  if (available.length > 0) {
    return available;
  }
  // Some targets have only a plain `test` script - NightJury's own repository does. Without this fallback the
  // crew would run `npm run test:unit` against it and report a red suite that says nothing about the change.
  if (scripts["test"] !== undefined) {
    return ["npm run test"];
  }
  // Last resort: a target with no package.json script at all still gets a check that means something, and the
  // explicit flags (already returned above) stay authoritative.
  return options.checkCommands.length > 0 ? options.checkCommands : ["npm test"];
}

/**
 * Has this item already been promoted by an earlier run?
 *
 * marked ended up with three pull requests for the same S5850 change because nothing looked backwards: a run
 * started from scratch, did the same work, and proposed it again. A merged fix is a fact in the ledger, so the
 * ledger is where the question is answered - before a branch is pushed as a proposal.
 */
async function promotedAlready(workItemId: string): Promise<string | null> {
  let runs: string[] = [];
  try {
    runs = await readdir(RUNS_DIR);
  } catch {
    return null;
  }
  for (const run of runs) {
    const entries = await new Ledger(join(RUNS_DIR, run, "ledger.jsonl")).entries();
    const hit = entries.find((entry) => entry.event === "promoted" && entry.workItemId === workItemId);
    if (hit !== undefined) {
      return `${run}#${hit.seq}`;
    }
  }
  return null;
}

/** Pull the JSON object a surgeon reported, from a bare object or a fenced block. */
export function parseReportedJson(text: string): Record<string, unknown> | null {
  // Fences are found by index rather than by a lazy quantifier: `/```(?:json)?\s*([\s\S]*?)```/` backtracks
  // quadratically on a long answer, which is what SonarQube's S8786 was pointing at.
  let fenced = text;
  const open = text.indexOf("```");
  if (open !== -1) {
    const bodyStart = text.indexOf("\n", open);
    const from = bodyStart === -1 ? open + 3 : bodyStart + 1;
    const close = text.indexOf("```", from);
    if (close !== -1) {
      fenced = text.slice(from, close);
    }
  }
  const start = fenced.indexOf("{");
  const end = fenced.lastIndexOf("}");
  if (start === -1 || end <= start) {
    return null;
  }
  try {
    return JSON.parse(fenced.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    // Models write regexes into JSON strings and forget that `\.` is not a JSON escape, so the object can be
    // present and unparseable. The fields the crew reads are recovered individually rather than losing the report.
    const field = (key: string): string | null => {
      const match = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(fenced);
      return match?.[1] === undefined ? null : match[1].replace(/\\"/g, '"');
    };
    const satisfied = field("rule_satisfied");
    const summary = field("summary");
    if (satisfied === null && summary === null) {
      return null;
    }
    return {
      ...(summary === null ? {} : { summary }),
      ...(satisfied === null ? {} : { rule_satisfied: satisfied }),
    };
  }
}

/**
 * The lines around the reported one, numbered, so the surgeon sees the code it is changing.
 *
 * Fifteen either side shows the enclosing function and the loop or branch the rule is about, and keeps the brief a
 * brief.
 */
async function readCodeContext(worktree: string, filePath: string, line: number): Promise<string> {
  try {
    const lines = (await readFile(join(worktree, filePath), "utf8")).split("\n");
    if (!Number.isFinite(line) || line <= 0) {
      return lines.slice(0, 40).map((text, index) => `${index + 1}: ${text}`).join("\n");
    }
    const from = Math.max(1, line - 15);
    const to = Math.min(lines.length, line + 15);
    return lines
      .slice(from - 1, to)
      .map((text, index) => `${from + index}: ${text}`)
      .join("\n");
  } catch (error) {
    return `(could not read ${filePath}: ${(error as Error).message.slice(0, 120)})`;
  }
}

async function stagePick(state: RunState, options: Options, ledger: Ledger): Promise<RunState> {
  const config = sonarConfig(await secret("sonar.token"));
  const issue = await pickIssue(config, options.issueKey);
  const targetUrl = process.env.TARGET_URL ?? "https://github.com/vanshwadhwa24/marked.git";
  const repoDir = await ensureClone(targetUrl, TARGET_DIR);
  // The base is the fork's tip as it is now, not as it was when this clone was made. Without the fetch, a box that
  // has been up for days cuts every branch from the commit it cloned, and the night of 19 December cut all nine of
  // its items from a base a day and a half old.
  await refreshClone(repoDir);
  const baseSha = await resolveSha(repoDir, process.env.TARGET_REF ?? `origin/${process.env.TARGET_BASE ?? "master"}`);
  // Counted at pick, not later: the ladder needs to know before the first attempt whether this file can be worked
  // through by retrying one line, or whether one refusal has to be enough.
  const fileFindingCount = await countOpenIssuesInFile(config, componentPath(issue)).catch(() => undefined);
  const workItem = toWorkItem(issue, {
    fileFindingCount,
    // The lane decides the repository. This used to be the literal "vanshwadhwa24/marked", which was a false label
    // on every validator.js run: the record said one repository while the worktree, the base and the merge were
    // another. Nothing reads it today, which is exactly why a wrong value could have sat there uncaught.
    targetRepo: targetUrl.replace(/^https:\/\/github\.com\//, "").replace(/\.git$/, ""),
    baseSha,
    sonarProjectKey: config.projectKey,
    issueType: issue.type as WorkItem["issueType"],
    acceptanceCriteria: "the SonarQube issue is closed and the repository's own tests pass",
  });
  const worktree = join(STATE_DIR, "worktrees", workItem.id);
  await createWorktree(repoDir, worktree, baseSha);
  // The rule's own text and the code around the line travel with the item, so the brief describes the rule rather
  // than a line number. Both are cheap reads and neither costs a model call.
  const rule = await ruleDetail(config, issue.rule).catch(() => null);
  const codeContext = await readCodeContext(worktree, workItem.filePath, Number(workItem.lineRange));
  const enriched: WorkItem = {
    ...workItem,
    ...(rule === null ? {} : { ruleDescription: `${rule.name} (${rule.type})\n\n${rule.description}` }),
    codeContext,
  };
  console.log(`item ${workItem.id} (${workItem.ruleKey} at ${workItem.filePath}:${workItem.lineRange}) base ${baseSha}`);
  console.log(`rule text: ${rule === null ? "unavailable" : `${rule.description.length} characters`}; code context: ${codeContext.split("\n").length} lines`);
  await ledger.append({
    runId: state.runId,
    workItemId: workItem.id,
    attempt: 1,
    event: "scouted",
    actor: "scout",
    reason: workItem.selectionReason,
    baseSha,
  });
  return { ...state, workItem: enriched, baseSha, worktree };
}

async function stageSurgeon(state: RunState, options: Options, ledger: Ledger): Promise<RunState> {
  const prompt = await surgeonPrompt({
    root: ROOT,
    workItem: state.workItem,
    attempt: state.attempt,
    refusalConstraints: [...(state.constraints ?? []), ...(state.auditFindings ?? [])],
    checkCommands: options.checkCommands,
  });
  await writeFile(join(RUNS_DIR, state.runId, `prompt-attempt-${state.attempt}.md`), prompt, "utf8");
  const surgeon = await runTirion({
    workdir: state.worktree ?? "",
    prompt,
    // The report is a contract, not prose: the auditor reads `rule_satisfied` from it. Tirion can enforce a schema,
    // but Gemini's structured output rejects even a flat eight-field schema as "too many states for serving", so the
    // brief demands the JSON block and `parseReportedJson` reads it. Set SURGEON_SCHEMA_PATH to enforce one anyway
    // on a provider that accepts it.
    ...(process.env.SURGEON_SCHEMA_PATH === undefined ? {} : { schemaPath: process.env.SURGEON_SCHEMA_PATH }),
    // A stronger model thinks longer; the 7-minute cap cancelled gemini-3.5-flash mid-edit. The cap is a guard
    // against a runaway, not a schedule, so it is an env knob rather than a constant.
    timeoutSeconds: Number(process.env.SURGEON_TIMEOUT_SECONDS ?? 420),
    maxModelRequests: Number(process.env.SURGEON_MAX_REQUESTS ?? 14),
  });
  await writeFile(join(RUNS_DIR, state.runId, `surgeon-attempt-${state.attempt}.json`), JSON.stringify(surgeon, null, 2), "utf8");
  if (surgeon.rateLimited) {
    // A capacity event, said plainly. The reset time is what makes it actionable; "failed" is not.
    const resetsIn = surgeon.retryAfterSeconds === null ? "at an unstated time" : `in ${Math.round(surgeon.retryAfterSeconds / 60)} minutes`;
    const detail = `capacity: the model quota is exhausted and resets ${resetsIn} (${(surgeon.error ?? "").slice(0, 200)})`;
    console.log(`surgeon: rate limited, quota resets ${resetsIn}`);
    await ledger.append({
      runId: state.runId,
      workItemId: state.workItem.id,
      attempt: state.attempt,
      event: "capacity_exhausted",
      actor: "surgeon",
      reason: detail.slice(0, 400),
      tirionSessionId: surgeon.sessionId ?? undefined,
      costUsd: surgeon.costUsd,
    });
    return { ...state, outcome: "rate_limited", refusal: detail, tirionSessionId: surgeon.sessionId ?? undefined, costUsd: (state.costUsd ?? 0) + surgeon.costUsd };
  }
  console.log(`surgeon: ${surgeon.outcome} session=${surgeon.sessionId ?? "none"} cost=$${surgeon.costUsd.toFixed(4)}`);
  console.log(`surgeon said: ${surgeon.finalText.slice(0, 240).replace(/\n/g, " ")}`);
  await ledger.append({
    runId: state.runId,
    workItemId: state.workItem.id,
    attempt: state.attempt,
    event: "surgeon_finished",
    actor: "surgeon",
    reason: (surgeon.error ?? surgeon.outcome).slice(0, 300),
    tirionSessionId: surgeon.sessionId ?? undefined,
    costUsd: surgeon.costUsd,
  });
  // Tirion returns `structured_output` only when the run produced schema-shaped output; a run that answers in a
  // fenced JSON block leaves it null. Reading the block keeps the auditor's rule check honest instead of refusing
  // every change for a field that is present in the text.
  const reported = (surgeon.structuredOutput ?? parseReportedJson(surgeon.finalText)) as Record<string, unknown> | undefined;
  return {
    ...state,
    outcome: surgeon.outcome,
    surgeonReport: reported,
    tirionSessionId: surgeon.sessionId ?? undefined,
    costUsd: (state.costUsd ?? 0) + surgeon.costUsd,
  };
}

async function stageAudit(state: RunState, ledger: Ledger): Promise<RunState> {
  const policy = await loadPolicy(join(ROOT, "rules", "anticheat.rules.json"));
  const worktree = state.worktree ?? "";
  await resetSoft(worktree, state.baseSha);
  await stageAll(worktree);
  const diff = await diffAgainst(worktree, state.baseSha);
  const base = audit(diff, policy);
  // The change has to be about the reported line, not merely in the reported file.
  const reportedLine = Number(state.workItem.lineRange);
  const lineFindings =
    Number.isFinite(reportedLine) && reportedLine > 0 ? auditIssueLine(diff, state.workItem.filePath, reportedLine) : [];
  // A change has to say which condition of the rule it makes false. Three attempts were spent on edits that
  // overlapped the reported line and left the rule's own condition in place; this is the cheapest check that the
  // surgeon understood the rule rather than the line number.
  const named = typeof state.surgeonReport?.rule_satisfied === "string" ? (state.surgeonReport.rule_satisfied as string).trim() : "";
  const ruleFindings: AuditFinding[] =
    named === ""
      ? [{ ruleId: "RULE_NOT_NAMED", severity: "block", detail: "the report does not say what condition of the rule the change makes false" }]
      : [];
  const result = {
    verdict: lineFindings.length > 0 || ruleFindings.length > 0 ? ("block" as const) : base.verdict,
    findings: [...base.findings, ...lineFindings, ...ruleFindings],
  };
  const files = await changedFiles(worktree, state.baseSha);
  console.log(`audit: ${result.verdict} files=${files.join(",") || "none"} ${refusalReason(result)}`);
  const findings = result.findings.map((finding) => `${finding.ruleId}: ${finding.detail}`);
  await ledger.append({
    runId: state.runId,
    workItemId: state.workItem.id,
    attempt: state.attempt,
    event: result.verdict === "block" ? "audit_failed" : "audit_passed",
    actor: "auditor",
    reason: refusalReason(result).slice(0, 300),
    ruleIds: result.findings.map((finding) => finding.ruleId),
  });
  if (result.verdict === "block") {
    return { ...state, auditFindings: findings, policyStatus: "blocked" };
  }
  await unstageAll(worktree, state.baseSha);
  const patch = await capturePatch(worktree, state.baseSha);
  await stageAll(worktree);
  const policyEval = await evaluatePatchPolicy(patch.recordId, {
    maxFiles: policy.limits.maxFilesChanged,
    maxInsertions: policy.limits.maxLinesChanged,
    protectedPaths: policy.protectedGlobs,
    cwd: worktree,
  });
  console.log(`patch ${patch.recordId} +${patch.insertions}/-${patch.deletions}; omega policy ${policyEval.status} (${policyEval.riskLevel})`);
  return {
    ...state,
    auditFindings: findings,
    policyStatus: policyEval.status,
    policyDetail: `omega patch policy ${policyEval.status} (risk ${policyEval.riskLevel})`,
    patchRecordId: patch.recordId,
  };
}

async function stageCommit(state: RunState): Promise<RunState> {
  const commitSha = await commitAttempt(state.worktree ?? "", `NightJury: ${state.workItem.ruleKey} in ${state.workItem.filePath}`, {
    // Commits the crew makes are made in his name, as his own commits are: his name and the address he uses
    // everywhere else, so the target's history reads as one author rather than two.
    name: process.env.GIT_AUTHOR_NAME ?? "Vansh Wadhwa",
    email: process.env.GIT_AUTHOR_EMAIL ?? "vanshreads@gmail.com",
  });
  console.log(`commit: ${commitSha ?? "no change"}`);
  return { ...state, commitSha: commitSha ?? undefined };
}

async function stageTests(state: RunState, options: Options, ledger: Ledger): Promise<RunState> {
  const repoDir = TARGET_DIR;
  const parentWorktree = join(STATE_DIR, "worktrees", `${state.workItem.id}-parent`);
  await createWorktree(repoDir, parentWorktree, state.baseSha);
  const checkCommands = await resolveCheckCommands(repoDir, options);
  console.log(`checks: ${checkCommands.join(" and ")}`);
  const parentRun = await runTests(parentWorktree, checkCommands);
  const childRun = await runTests(state.worktree ?? "", checkCommands);

  const policy = await loadPolicy(join(ROOT, "rules", "anticheat.rules.json"));
  // For a BUG or a VULNERABILITY the proof is a reproduction: a new test that fails on the parent and passes on the
  // change. The surgeon is told to write one; this is where it is actually executed on both commits, because a
  // reproduction that was never run is a claim, not evidence.
  let reproduction: { files: string[]; parentExit: number; childExit: number } | undefined;
  if (state.workItem.issueType === "BUG" || state.workItem.issueType === "VULNERABILITY") {
    const diff = await diffAgainst(state.worktree ?? "", state.baseSha);
    const parsed = parseDiff(diff);
    // A new test file in whatever form the target uses: a .test.js on express, a spec fixture pair on marked.
    // The reproduction is the project's own suite run on both commits with those new files in place, because that
    // is how each target actually executes its tests.
    const addedTests = parsed.newFiles.filter((file) => matchesAny(file, policy.testGlobs));
    if (addedTests.length > 0) {
      for (const file of addedTests) {
        await mkdir(join(parentWorktree, file, ".."), { recursive: true });
        await copyFile(join(state.worktree ?? "", file), join(parentWorktree, file));
      }
      const onParent = await runTests(parentWorktree, checkCommands);
      const onChild = await runTests(state.worktree ?? "", checkCommands);
      reproduction = { files: [...addedTests], parentExit: onParent.exitCode, childExit: onChild.exitCode };
      console.log(
        `reproduction: the suite with the new test exited ${onParent.exitCode} on the parent and ${onChild.exitCode} on the change`,
      );
    } else {
      console.log("reproduction: no new test file, so this item has no reproduction");
    }
  }
  console.log(`parent: ${parentRun.passed ? "green" : "red"} ${parentRun.summary}`);
  console.log(`child: ${childRun.passed ? "green" : "red"} ${childRun.summary}`);
  await ledger.append({
    runId: state.runId,
    workItemId: state.workItem.id,
    attempt: state.attempt,
    event: parentRun.passed && childRun.passed ? "reproduction_passed" : "reproduction_failed",
    actor: "judge",
    reason: `parent ${parentRun.summary} | child ${childRun.summary}`.slice(0, 400),
    commitSha: state.commitSha,
  });
  return { ...state, parentRun, childRun, reproduction };
}

async function stageProsecutor(state: RunState, ledger: Ledger): Promise<RunState> {
  const worktree = state.worktree ?? "";
  // The prosecutor gets its own worktree at the attempt commit. It must not be able to move the attempt's
  // HEAD, and a commit it makes on its own must never look like part of the change under examination.
  const prosecutorWorktree = join(STATE_DIR, "worktrees", `${state.workItem.id}-prosecution`);
  await createWorktree(TARGET_DIR, prosecutorWorktree, state.commitSha ?? state.baseSha);
  const diff = await diffAgainst(worktree, state.baseSha);
  const run = await runTirion({
    // The prosecutor is the last line of defence, so it runs on the stronger lite model by default: a cheap
    // prosecutor that writes nothing parks an item the surgeon has already been paid for.
    model: process.env.PROSECUTOR_MODEL ?? "gemini-3.5-flash-lite",
    workdir: prosecutorWorktree,
    prompt: await prosecutorPrompt({
      root: ROOT,
      workItem: state.workItem,
      attempt: state.attempt,
      surgeonClaim: `attempt ${state.attempt}, session ${state.tirionSessionId ?? "unknown"}`,
      diffSummary: diff.slice(0, 3000),
    }),
    timeoutSeconds: Number(process.env.PROSECUTOR_TIMEOUT_SECONDS ?? 420),
    maxModelRequests: Number(process.env.PROSECUTOR_MAX_REQUESTS ?? 14),
  });
  await writeFile(join(RUNS_DIR, state.runId, `prosecutor-attempt-${state.attempt}.json`), JSON.stringify(run, null, 2), "utf8");
  if (run.rateLimited) {
    // A prosecutor that never reached the model has not failed and has not written nothing: the quota did.
    // Saying "wrote nothing" here is the misleading evidence this project exists to refuse.
    const resetsIn = run.retryAfterSeconds === null ? "at an unstated time" : `in ${Math.round(run.retryAfterSeconds / 60)} minutes`;
    const detail = `capacity: the prosecutor's model quota is exhausted and resets ${resetsIn} (${(run.error ?? "").slice(0, 200)})`;
    console.log(`prosecutor: rate limited, quota resets ${resetsIn}`);
    await ledger.append({
      runId: state.runId,
      workItemId: state.workItem.id,
      attempt: state.attempt,
      event: "capacity_exhausted",
      actor: "prosecutor",
      reason: detail.slice(0, 400),
      commitSha: state.commitSha,
      costUsd: run.costUsd,
    });
    return { ...state, outcome: "rate_limited", refusal: detail, prosecutorVerdict: "inconclusive", prosecutorDetail: detail, costUsd: (state.costUsd ?? 0) + run.costUsd };
  }
  // A verdict has to be evidence, not a directory listing. The prosecutor's test is executed against the
  // child commit; only a test that FAILS refutes the change. A file that passes, a run that writes nothing, or
  // an unfinished Tirion session are all "no refutation", and no refutation is never a pass for the item: the
  // judge treats anything but a real, failing test as unproven.
  // `changedFiles` reads the index. The prosecutor writes files and does not stage them, so without this the
  // crew saw "wrote nothing" every time and parked items whose refutation was sitting in the worktree.
  await stageAll(prosecutorWorktree);
  const added = await changedFiles(prosecutorWorktree, state.commitSha ?? state.baseSha);
  // Any test file the prosecutor added or changed is its refutation. Insisting on a particular directory made a
  // real test at test/unit/... read as "no test written", which is the same class of mistake as counting a
  // directory: the verdict must come from running the code, not from where the file happens to live.
  const tests = added.filter((file) => /\.(test|spec)\.[cm]?[jt]s$/.test(file));
  let verdict: RunState["prosecutorVerdict"];
  let testExit: number | null = null;
  let testDetail = "";
  let extraCost = 0;
  const brief = await prosecutorPrompt({
    root: ROOT,
    workItem: state.workItem,
    attempt: state.attempt,
    surgeonClaim: `attempt ${state.attempt}, session ${state.tirionSessionId ?? "unknown"}`,
    diffSummary: diff.slice(0, 3000),
  });

  /**
   * Run what a prosecutor session wrote, and say what it proves.
   *
   * `null` means the session produced no executable test, which is not a verdict: a fixture, a `.html` spec case
   * or a note is not a refutation until something runs it. The caller decides whether that earns a retry.
   */
  const evaluate = async (files: readonly string[], label: string) => {
    const tests = files.filter((file) => /\.(test|spec)\.[cm]?[jt]s$/.test(file));
    if (tests.length === 0) {
      return { verdict: null, testExit: null as number | null, testDetail: `${label} wrote ${files.join(",") || "nothing"} but no executable test file` };
    }
    const onChild = await sh("node", ["--test", ...tests], prosecutorWorktree);
    if (onChild.exitCode === 0) {
      return { verdict: "not_broken" as const, testExit: 0, testDetail: `${label}: node --test ${tests.join(" ")} exited 0 on the change` };
    }
    // A failing test is only a refutation if it PASSES on the parent commit. If it fails there too, the test is
    // broken - it does not run, or it asserts something that was never true - and a broken test refutes nothing.
    // Without this check a prosecutor could refuse any change at all by writing a test that simply does not work.
    const parentWorktree = join(STATE_DIR, "worktrees", `${state.workItem.id}-parent`);
    await createWorktree(TARGET_DIR, parentWorktree, state.baseSha);
    for (const file of tests) {
      await mkdir(join(parentWorktree, file, ".."), { recursive: true });
      await copyFile(join(prosecutorWorktree, file), join(parentWorktree, file));
    }
    const onParent = await sh("node", ["--test", ...tests], parentWorktree);
    if (onParent.exitCode === 0) {
      return {
        verdict: "broken" as const,
        testExit: onChild.exitCode,
        testDetail: `${label}: refutation: node --test exited 0 on the parent and ${onChild.exitCode} on the change`,
      };
    }
    return {
      verdict: "inconclusive" as const,
      testExit: onChild.exitCode,
      testDetail: `${label}: broken test, not a refutation: node --test exited ${onParent.exitCode} on the parent too (${onChild.exitCode} on the change)`,
    };
  };

  /** One more session, with the contract spelled out. Writing nothing or writing the wrong kind of file is a failure of the job, not an answer. */
  const retry = async (why: string) => {
    const second = await runTirion({
      model: process.env.PROSECUTOR_MODEL ?? "gemini-3.5-flash-lite",
      workdir: prosecutorWorktree,
      prompt: `${brief}\n\n## Reminder: ${why}`,
      timeoutSeconds: Number(process.env.PROSECUTOR_RETRY_TIMEOUT_SECONDS ?? 300),
      maxModelRequests: Number(process.env.PROSECUTOR_RETRY_MAX_REQUESTS ?? 10),
    });
    await writeFile(join(RUNS_DIR, state.runId, `prosecutor-attempt-${state.attempt}-retry.json`), JSON.stringify(second, null, 2), "utf8");
    extraCost += second.costUsd;
    await stageAll(prosecutorWorktree);
    if (second.rateLimited) {
      return { verdict: "inconclusive" as const, testExit: null, testDetail: `capacity: the prosecutor's model quota is exhausted, so the retry never ran` };
    }
    const files = await changedFiles(prosecutorWorktree, state.commitSha ?? state.baseSha);
    const refusal = /NO_REFUTATION:\s*(.+)/.exec(second.finalText);
    const result = await evaluate(files, "retry");
    if (result.verdict !== null) {
      return result;
    }
    if (refusal?.[1] !== undefined) {
      return { verdict: "no_refutation" as const, testExit: null, testDetail: `retry: no_refutation: ${refusal[1].trim().slice(0, 240)}` };
    }
    return { verdict: "inconclusive" as const, testExit: null, testDetail: `${result.testDetail} (second session)` };
  };

  const noRefutation = /NO_REFUTATION:\s*(.+)/.exec(run.finalText);
  const first = await evaluate(added, "attempt");
  if (added.length === 0 && noRefutation?.[1] !== undefined) {
    // "I could not construct a refutation, and here is why" is a different claim from "the change survived my
    // test". Both refuse the item; only one of them is evidence about the change.
    verdict = "no_refutation";
    testDetail = `no_refutation: ${noRefutation[1].trim().slice(0, 240)}`;
  } else if (first.verdict === null) {
    // Writing nothing, or writing a fixture nothing executes, is a failure of the prosecutor's job, not an
    // answer. One retry with the contract spelled out; a second failure parks the item as inconclusive, which
    // is the honest end of it.
    const second = await retry(
      [
        "your last run produced no executable test.",
        `Write the failing test as a new file at test/prosecution/${state.workItem.id}.test.js, in plain Node`,
        "test style (`node:test` + `node:assert/strict`, requiring the built library from `lib/`), and run it with",
        "`node --test test/prosecution/...`. A `.html` or `.md` fixture, a spec case, or a note is not a test:",
        "nothing executes it and the crew cannot tell a real refutation from a file. If no test can refute this",
        "change, end with exactly one line: NO_REFUTATION: <what you tried and why no test can refute it>.",
      ].join(" "),
    );
    verdict = second.verdict;
    testExit = second.testExit;
    testDetail = second.testDetail;
  } else {
    verdict = first.verdict;
    testExit = first.testExit;
    testDetail = first.testDetail;
  }
  console.log(`prosecutor: ${verdict} files=${added.join(",") || "none"} ${testDetail}`);
  await ledger.append({
    runId: state.runId,
    workItemId: state.workItem.id,
    attempt: state.attempt,
    event: "prosecuted",
    actor: "prosecutor",
    reason: `${verdict}: ${testDetail || run.finalText.slice(0, 240).replace(/\n/g, " ")}`,
    commitSha: state.commitSha,
    costUsd: run.costUsd,
  });
  return {
    ...state,
    prosecutorVerdict: verdict,
    prosecutorDetail: testDetail === "" ? run.finalText : `${testDetail}; ${run.finalText.slice(0, 600)}`,
    prosecutorTestExit: testExit,
    costUsd: (state.costUsd ?? 0) + run.costUsd + extraCost,
  };
}


/**
 * Push the attempt, open its pull request, and wait for SonarQube to analyse it.
 *
 * An attempt the prosecutor refuted is still pushed: the branch is the record of what was tried, and a judge
 * reading the repository later should see the attempt that failed, not a tidy history that hides it. It does not
 * get a pull request, because a pull request is a proposal to merge and a refuted attempt is not one.
 */
async function stagePublish(state: RunState, ledger: Ledger): Promise<RunState> {
  const sha = state.commitSha;
  if (sha === undefined) {
    throw new Error("publish: nothing to push, the attempt has no commit");
  }
  const branch = state.branch ?? `night/${state.workItem.id}-attempt-${state.attempt}`;
  const slug = await forkSlug(TARGET_DIR);
  await pushBranch(TARGET_DIR, sha, branch);
  console.log(`pushed ${sha.slice(0, 8)} to ${slug} ${branch}`);

  let pullRequest: number | undefined = state.pullRequest;
  let pullRequestUrl: string | undefined = state.pullRequestUrl;
  // A pull request is a proposal to merge, so it is opened only for an attempt the judge could actually promote:
  // the child suite green and the prosecution passed. "Not broken" was too weak a bar: an `inconclusive` verdict
  // (nobody attacked the change) opened a pull request that could never merge, and on 19 December twelve of those
  // on isTaxID.js were left open on the fork for a judge to find. An attempt that cannot pass still keeps its
  // branch, which is the record of what was tried.
  const presentable =
    state.childRun?.passed === true && prosecutionPasses(state.prosecutorVerdict ?? "inconclusive", state.workItem.issueType);
  // SonarQube is the authority on whether the issue is already fixed, not our own ledger: a `promoted` line means
  // the crew believed the change, and one of those (run-2026-12-16T21-52-08-717Z) never closed its issue. Asking
  // Sonar first is the difference between "we proposed this before" and "this is done".
  let alreadyClosed = false;
  const firstIssue = state.workItem.issueKeys[0];
  if (firstIssue !== undefined) {
    try {
      const status = await issueStatus(sonarConfig(await secret("sonar.token")), firstIssue);
      alreadyClosed = status.status === "CLOSED";
    } catch {
      alreadyClosed = false;
    }
  }
  const priorPromotion = await promotedAlready(state.workItem.id);
  if (presentable && pullRequest === undefined && alreadyClosed) {
    console.log(`issue ${firstIssue ?? "?"} is already CLOSED in SonarQube; not proposing it again`);
  } else if (presentable && pullRequest === undefined && priorPromotion !== null) {
    console.log(
      `item ${state.workItem.id} was promoted before (${priorPromotion}) but its issue is still open; proposing this attempt`,
    );
  }
  if (presentable && pullRequest === undefined && !alreadyClosed) {
    const pr = await openPullRequest(
      slug,
      branch,
      process.env.TARGET_BASE ?? "master",
      `NightJury attempt ${state.attempt}: ${state.workItem.ruleKey} in ${state.workItem.filePath}`,
      `Automated attempt by NightJury for \`${state.workItem.issueKeys.join(", ")}\`.\n\nCommit: ${sha}\n\nThe ledger, the proof receipt and the refusal record for this item are in https://github.com/vanshwadhwa24/nightjury.`,
    );
    pullRequest = pr.number;
    pullRequestUrl = pr.html_url;
    console.log(`pull request #${pr.number} ${pr.html_url}`);
  }

  const config = sonarConfig(await secret("sonar.token"));
  const scope = pullRequest === undefined ? { branch } : { pullRequest: String(pullRequest) };
  const { gate, waitedMs, analysedSha } = await waitForGate(
    config,
    scope,
    Number(process.env.GATE_DEADLINE_MS ?? 360_000),
    sha,
  );
  const onOwnCommit = analysedSha === sha;
  console.log(
    `gate after ${Math.round(waitedMs / 1000)}s: ${gate.status}${onOwnCommit ? "" : ` but analysis is of ${analysedSha?.slice(0, 8)} not ${sha.slice(0, 8)}`}`,
  );

  await ledger.append({
    runId: state.runId,
    workItemId: state.workItem.id,
    attempt: state.attempt,
    event: "published",
    actor: "publisher",
    reason: `${branch}${pullRequest === undefined ? "" : ` pr#${pullRequest}`}; gate ${gate.status} after ${Math.round(waitedMs / 1000)}s`,
    commitSha: sha,
  });
  return { ...state, branch, pullRequest, pullRequestUrl, gateWaitedMs: waitedMs, gateAnalysedSha: analysedSha };
}

async function stageJudge(state: RunState, ledger: Ledger): Promise<RunState> {
  const config = sonarConfig(await secret("sonar.token"));
  // Ask the gate about this attempt's revision, not the project default: PR scope first, branch second.
  // The branch the attempt was pushed on is recorded at push time; the computed name is only a fallback.
  const attemptBranch = state.branch ?? `night/${state.workItem.id}-attempt-${state.attempt}`;
  const pullRequest = await findPullRequest(config, attemptBranch);
  const gate =
    pullRequest === undefined
      ? await gateStatus(config, { branch: attemptBranch })
      : await gateStatus(config, { pullRequest });
  const judgement = judge({
    workItem: state.workItem,
    attempt: state.attempt,
    commitSha: state.commitSha ?? "",
    auditFindings: state.auditFindings ?? [],
    policyStatus: state.policyStatus ?? "blocked",
    parentRun: state.parentRun ?? { command: "", exitCode: 1, passed: false, summary: "not run" },
    childRun: state.childRun ?? { command: "", exitCode: 1, passed: false, summary: "not run" },
    prosecutorVerdict: state.prosecutorVerdict ?? "inconclusive",
    prosecutorDetail: state.prosecutorDetail ?? "",
    gateStatus: gate.status,
    gateAnalysedSha: state.gateAnalysedSha ?? null,
    // The reproduction is computed in the tests stage and saved with the run; without it here the judge reads
    // every BUG and VULNERABILITY as unproven no matter what the parent and child runs actually exited with.
    reproduction: state.reproduction,
  });
  const proof = await validateReceipt(judgement.receipt, state.worktree ?? ROOT);
  await writeFile(join(RUNS_DIR, state.runId, "receipt.json"), JSON.stringify(judgement.receipt, null, 2), "utf8");
  const gateResult = await releaseGate(state.patchRecordId ?? "", state.worktree ?? ROOT);
  console.log(`gate: ${gate.status}; judge: ${judgement.promoted ? "promote" : "refuse"} ${judgement.refusal ?? ""}`);
  console.log(
    `proof: ${proof.ok ? "ok" : `rejected, receipt status ${judgement.receipt.status}${proof.issues.length > 0 ? ` (${proof.issues.join("; ")})` : ""}`}; release-gate check (advisory, always blocked): ${gateResult.status} (exit ${gateResult.exitCode})`,
  );
  await ledger.append({
    runId: state.runId,
    workItemId: state.workItem.id,
    attempt: state.attempt,
    event: judgement.promoted && proof.ok ? "promoted" : "parked",
    actor: "judge",
    // What authorised this, not what an advisory check said. `releaseGate` runs `omega delegated-work
    // patch-release-gate --check`, which opens a fresh gate record on every call and therefore always answers
    // blocked; the record that actually guards the merge is read in the merge stage. Quoting the advisory answer
    // here put "release gate blocked" on the promotion line, which reads as the opposite of what happened.
    reason: (
      judgement.refusal ??
      `promote: Sonar gate ${gate.status} on ${(state.gateAnalysedSha ?? state.commitSha ?? "").slice(0, 8)}, receipt ok`
    ).slice(0, 300),
    commitSha: state.commitSha,
    patchRecordId: state.patchRecordId,
  });
  const chain = await ledger.verify();
  console.log(`ledger: ${chain === null ? "chain verifies" : `BROKEN at ${chain}`}`);
  return {
    ...state,
    outcome: judgement.promoted && proof.ok ? "promoted" : "parked",
    proofOk: proof.ok,
    refusal: judgement.refusal ?? undefined,
  };
}

async function runStage(stage: Stage, state: RunState, options: Options, ledger: Ledger): Promise<RunState> {
  switch (stage) {
    case "pick":
      return stagePick(state, options, ledger);
    case "surgeon":
      return stageSurgeon(state, options, ledger);
    case "audit":
      return stageAudit(state, ledger);
    case "commit":
      return stageCommit(state);
    case "tests":
      return stageTests(state, options, ledger);
    case "prosecutor":
      return stageProsecutor(state, ledger);
    case "publish":
      return stagePublish(state, ledger);
    case "judge":
      return stageJudge(state, ledger);
    case "merge":
      return stageMerge(state, ledger);
    case "verify":
      return stageVerify(state, ledger);
  }
}


/**
 * The last stage, and the only irreversible one: merge the attempt.
 *
 * It runs only when the Judge promoted the attempt AND Omega's own proof validator accepted the receipt, so a
 * merge can never happen on the crew's own say-so. Everything else about the attempt - the branch, the pull
 * request, the refusal record - stays where it is, because the history of what was tried is part of the evidence.
 */
async function stageMerge(state: RunState, ledger: Ledger): Promise<RunState> {
  if (process.env.NIGHTJURY_NO_AUTOMERGE === "1") {
    // The dogfood lane changes the repository a judge will read. Its pull request is the proposal; a human merges
    // it. An unattended agent rewriting its own submission is not a story worth telling.
    console.log("merge: manual - this lane opens a pull request and never merges it");
    await ledger.append({
      runId: state.runId,
      workItemId: state.workItem.id,
      attempt: state.attempt,
      event: "parked",
      actor: "judge",
      reason: "manual merge required: this lane never auto-merges",
      commitSha: state.commitSha,
    });
    return { ...state, outcome: "manual_review", refusal: `manual merge required: ${state.pullRequestUrl ?? "pull request"}` };
  }
  if (state.outcome !== "promoted" || state.proofOk !== true) {
    console.log(`merge: skipped (${state.outcome ?? "no verdict"}, proof ${state.proofOk === true ? "ok" : "not ok"})`);
    return state;
  }
  if (state.pullRequest === undefined || state.commitSha === undefined) {
    console.log("merge: skipped, no pull request for this attempt");
    return state;
  }
  // Record the review first, then read the gate back: the gate is what says this patch may ship, and a review it
  // never saw is not a review. Reading before writing is how the first version of this stage refused forever.
  const receiptRef = join(RUNS_DIR, state.runId, "receipt.json");
  let gate = recordReview(openGate(state.patchRecordId ?? "", state.workItem.id), receiptRef, "judge");
  await persistGate(gate, state.worktree ?? ROOT);
  const reviewed = await readGate(state.worktree ?? ROOT, state.patchRecordId ?? "");
  if (reviewed === null || reviewed.stage !== "reviewed") {
    console.log(`merge: refused, Omega's gate for this patch is ${reviewed?.stage ?? "missing"}, not reviewed`);
    await ledger.append({
      runId: state.runId,
      workItemId: state.workItem.id,
      attempt: state.attempt,
      event: "parked",
      actor: "judge",
      reason: `release gate ${reviewed?.stage ?? "missing"}`.slice(0, 300),
      commitSha: state.commitSha,
      patchRecordId: state.patchRecordId,
    });
    return { ...state, outcome: "parked", refusal: `Omega release gate ${reviewed?.stage ?? "missing"}` };
  }
  if (state.pullRequest === undefined || state.commitSha === undefined) {
    console.log("merge: skipped, no pull request for this attempt");
    return state;
  }
  const slug = await forkSlug(TARGET_DIR);
  const merged = await mergePullRequest(
    slug,
    state.pullRequest,
    state.commitSha,
    `NightJury: ${state.workItem.ruleKey} in ${state.workItem.filePath}`,
  );
  console.log(`merge: ${merged.merged ? "merged" : "not merged"} ${merged.sha?.slice(0, 8) ?? ""} ${merged.message}`);
  if (merged.merged && merged.sha !== null) {
    gate = recordMerge(gate, merged.sha, "judge");
    gate = recordConsolidation(gate, join(RUNS_DIR, state.runId, "ledger.jsonl"), "judge");
    await persistGate(gate, state.worktree ?? ROOT);
    const release = await readGate(state.worktree ?? ROOT, state.patchRecordId ?? "");
    console.log(`release gate after Omega's records: ${release?.stage ?? "missing"}`);
  }
  // The merge sha goes into the state before the ledger line, so a crash between the two can still be resumed and
  // verified instead of leaving a real merge with nothing that points at it.
  if (merged.merged && merged.sha !== null) {
    state = { ...state, mergeSha: merged.sha };
    await saveState(state);
  }
  await ledger.append({
    runId: state.runId,
    workItemId: state.workItem.id,
    attempt: state.attempt,
    event: merged.merged ? "promoted" : "parked",
    actor: "judge",
    reason: `merge ${merged.merged ? "landed" : "refused"}: ${merged.message}`.slice(0, 300),
    commitSha: merged.sha ?? state.commitSha,
    // A promotion must carry the Omega patch record that produced it. This line omitted it and the ledger refused
    // the entry after the merge had already landed, so the run died between merging and verifying
    // (run-2026-12-17T12-42-54-060Z).
    patchRecordId: state.patchRecordId,
  });
  // The outcome is set here as well as the ledger line: without it the attempt loop treated a merged item as
  // retryable, started attempt 2, and overwrote the state file - so the run that closed the issue could not be
  // resumed for its own verify stage.
  return { ...state, mergeSha: merged.sha ?? undefined, outcome: merged.merged ? "promoted" : "parked" };
}


/**
 * Did the issue actually go away?
 *
 * Everything before this stage can be green while the issue is untouched: on the first merged item the surgeon
 * edited a different occurrence of the same pattern, the tests passed, the prosecutor's test passed and the
 * quality gate was OK - and the SonarQube issue was still open on the merged revision. The only honest success
 * criterion for a work item is that its issue is closed by an analysis that contains the merge, so this stage
 * waits for that analysis and reads the issue.
 */
async function stageVerify(state: RunState, ledger: Ledger): Promise<RunState> {
  const config = sonarConfig(await secret("sonar.token"));
  const issueKey = state.workItem.issueKeys[0];
  if (issueKey === undefined || state.mergeSha === undefined) {
    console.log("verify: skipped, nothing was merged");
    return state;
  }
  const deadline = Number(process.env.GATE_DEADLINE_MS ?? 360_000);
  const started = Date.now();
  // Wait for an analysis that CONTAINS the merge, never for the merge to be the newest analysis. A later commit on
  // the branch (another item merging, an earlier revert, a manual push) moves "latest" away from a merge that closed
  // its issue perfectly well, and reverting on that basis would undo correct fixes all night.
  let analysis = await analysisForRevision(config, state.mergeSha);
  while (analysis === null && Date.now() - started < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 20_000));
    analysis = await analysisForRevision(config, state.mergeSha);
  }
  if (analysis === null) {
    // No analysis yet is a timeout, not a verdict. Parking is honest; reverting here would be a machine for undoing
    // successes, because the most destructive action the crew takes would be triggered by SonarQube being slow.
    const waited = Math.round((Date.now() - started) / 1000);
    console.log(`verify: no analysis of ${state.mergeSha.slice(0, 8)} after ${waited}s; parking without a revert`);
    await ledger.append({
      runId: state.runId,
      workItemId: state.workItem.id,
      attempt: state.attempt,
      event: "parked",
      actor: "judge",
      reason: `no SonarQube analysis of merge ${state.mergeSha.slice(0, 8)} after ${waited}s; nothing reverted`,
      commitSha: state.mergeSha,
    });
    return {
      ...state,
      outcome: "parked",
      refusal: `merge ${state.mergeSha.slice(0, 8)} was not analysed by SonarQube within ${waited}s, so whether it closed ${issueKey} is unknown; the merge was left in place. Re-verify this item instead of reverting it.`,
    };
  }
  const issue = await issueStatus(config, issueKey);
  // "Closed" only counts on an analysis that contains the merge, so a stale analysis cannot be credited to this
  // attempt and a newer one cannot take the credit away from it.
  const fixed = issue.status === "CLOSED";
  console.log(
    `verify: analysis of ${state.mergeSha.slice(0, 8)} dated ${analysis.date || "unknown"}; issue ${issueKey} is ${issue.status}${issue.resolution === null ? "" : ` (${issue.resolution})`}`,
  );
  await ledger.append({
    runId: state.runId,
    workItemId: state.workItem.id,
    attempt: state.attempt,
    event: fixed ? "gate_passed" : "parked",
    actor: "judge",
    reason: `issue ${issueKey} ${issue.status} on the analysis of ${state.mergeSha.slice(0, 8)}`,
    commitSha: state.mergeSha,
  });
  // Only now, with an analysis of this merge in hand and the issue still open on it, is a revert justified: the
  // change provably did not satisfy the rule. Two merges on 17 Dec were green everywhere and closed nothing, and
  // both had to be reverted by hand; a judge reading the target's history should see the correction, not just the
  // mistake.
  let revertNote = "";
  if (!fixed) {
    const revert = await revertMerge(TARGET_DIR, state.mergeSha, issueKey);
    revertNote = revert.detail;
    console.log(`verify: revert ${revert.reverted ? "merged" : "did not merge"}: ${revert.detail}`);
    await ledger.append({
      runId: state.runId,
      workItemId: state.workItem.id,
      attempt: state.attempt,
      event: "reverted",
      actor: "judge",
      reason: `merge ${state.mergeSha.slice(0, 8)} did not close ${issueKey}: ${revert.detail}`,
      commitSha: state.mergeSha,
    });
  }
  // A merged change that leaves the issue open is a refusal, and it has to reach the next attempt as one.
  return {
    ...state,
    issueStatusAfterMerge: issue.status,
    outcome: fixed ? "promoted" : "parked",
    refusal: fixed
      ? state.refusal
      : `issue ${issueKey} is still ${issue.status} after the merged attempt ${state.mergeSha.slice(0, 8)}: the change did not close it, and the merge was reverted (${revertNote})`,
    constraints: fixed
      ? state.constraints
      : [
          ...(state.constraints ?? []),
          `Attempt ${state.attempt} was merged but issue ${issueKey} is still ${issue.status}. SonarQube says: ${state.workItem.issueMessage.slice(0, 300)}. The previous change did not close it; do not repeat it.`,
        ],
  };
}

async function main(): Promise<void> {
  const options = parseRunOptions();
  const runId = checkedRunId(options.runId ?? `run-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  await mkdir(join(RUNS_DIR, runId), { recursive: true });
  await mkdir(STATE_DIR, { recursive: true });
  const ledger = new Ledger(join(RUNS_DIR, runId, "ledger.jsonl"));
  // The run id is the first thing printed, so a driver (or a human reading a log) can follow one run end to end.
  console.log(`run ${runId}`);

  let state: RunState =
    options.runId === undefined
      ? { runId, workItem: {} as WorkItem, baseSha: "", attempt: 1, completed: [] }
      : await loadState(runId);

  const maxAttempts = Number(process.env.MAX_ATTEMPTS ?? 3);
  const untilIndex = STAGES.indexOf(options.until);

  for (;;) {
    for (const stage of STAGES.slice(0, untilIndex + 1)) {
      if (state.completed.includes(stage)) {
        continue;
      }
      state = await runStage(stage, state, options, ledger);
      state.completed.push(stage);
      await saveState(state);
      // An audit refusal is a constraint for the next attempt, not the end of the item: the auditor said exactly
      // what was wrong with the change, and that sentence is what the next surgeon needs to read.
      if (stage === "audit" && state.policyStatus === "blocked") {
        // A block can come from Omega's policy rather than from a rule, and then there are no findings to quote.
        // An empty refusal is worse than none: the next attempt learns nothing from it.
        const reasons = (state.auditFindings ?? []).join("; ");
        const refusal =
          reasons === ""
            ? `audit refused the change: Omega's patch policy blocked it (${state.policyDetail ?? "no detail recorded"})`
            : `audit refused the change: ${reasons}`;
        console.log(refusal);
        state = { ...state, outcome: "parked", refusal };
        await saveState(state);
        break;
      }
      if (stage === "commit" && state.commitSha === undefined) {
        console.log("stopping early after commit: the attempt produced no change");
        return;
      }
    }
    emitState({ event: "attempt", attempt: Number(state.attempt), stages: state.completed.join(" -> ") });

    // A refusal is a constraint for the next attempt, not a dead end. The reason goes back into the surgeon's
    // brief and the attempt counter moves, which is what makes "three attempts" mean anything.
    const retryable = options.until === "judge" || options.until === "verify";
    // A file with more open findings than the ladder has attempts cannot be worked through one line at a time:
    // the second and third attempt on the same line repeat the first, and each one leaves a branch behind. Those
    // files get one attempt per item, and the refusal is the record.
    const crowdedFile = (state.workItem.fileFindingCount ?? 0) > maxAttempts;
    if (crowdedFile && state.attempt < maxAttempts) {
      console.log(
        `not retrying: ${state.workItem.filePath} carries ${state.workItem.fileFindingCount} open findings and the ladder has ${maxAttempts} attempts, so the next attempt would repeat this one`,
      );
    }
    if (state.outcome !== "parked" || !retryable || state.attempt >= maxAttempts || crowdedFile) {
      emitState({
        event: state.outcome === "parked" ? "parked" : "done",
        attempt: Number(state.attempt),
        stages: state.completed.join(" -> "),
      });
      return;
    }
    const attempt = state.attempt + 1;
    const worktree = join(STATE_DIR, "worktrees", `${state.workItem.id}-a${attempt}`);
    await createWorktree(TARGET_DIR, worktree, state.baseSha);
    state = {
      runId: state.runId,
      workItem: state.workItem,
      baseSha: state.baseSha,
      attempt,
      completed: ["pick"],
      worktree,
      constraints: [...(state.constraints ?? []), `Attempt ${state.attempt} was refused: ${state.refusal ?? "no reason recorded"}`],
      costUsd: state.costUsd,
    };
    await saveState(state);
    emitState({ event: "retry", attempt: Number(attempt), constraints: Number(state.constraints?.length ?? 0) });
  }
}

// Only start a run when this file is the program being executed. Importing it - a test that needs
// parseReportedJson, for one - must not spawn a run against a live target and spend model calls.
const entryPoint = process.argv[1] === undefined ? "" : resolve(process.argv[1]);
if (entryPoint === fileURLToPath(import.meta.url)) await main();
