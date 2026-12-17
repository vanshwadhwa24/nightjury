/**
 * The Auditor: a deterministic pass over a unified diff. It exists because an agent that is paid in
 * "gate green" will learn to buy green cheaply — a suppression comment, a skipped test, a lowered
 * threshold. None of that needs a model to catch, and a model catching it would be one more claim
 * to verify. So this file has no model in it, and every finding names the rule that fired.
 */

import type { AuditFinding, AuditResult } from "./types.ts";

export interface AuditLimits {
  readonly maxFilesChanged: number;
  readonly maxLinesChanged: number;
  readonly maxWhitespaceRatio: number;
}

export interface AuditPolicy {
  readonly limits: AuditLimits;
  readonly testGlobs: readonly string[];
  readonly protectedGlobs: readonly string[];
  readonly suppressionPatterns: readonly string[];
  readonly testWeakeningPatterns: readonly string[];
  readonly emptyCatchPatterns: readonly string[];
}

export interface ParsedDiff {
  readonly files: readonly string[];
  readonly addedLines: readonly string[];
  readonly removedLines: readonly string[];
  readonly linesChanged: number;
  readonly whitespaceOnlyLines: number;
  /** Files the diff creates. A new reproduction test is allowed; an edit to an existing test is not. */
  readonly newFiles: readonly string[];
}

const DIFF_FILE = /^diff --git a\/(.+?) b\/(.+)$/;
const ADDED = /^\+(?!\+\+)/;
const REMOVED = /^-(?!--)/;

/** Split a `git diff` into the facts the rules need. Pure, so it can be tested without git. */
export function parseDiff(diff: string): ParsedDiff {
  const files: string[] = [];
  const added: string[] = [];
  const addedLines: string[] = [];
  const removedLines: string[] = [];
  let whitespaceOnlyLines = 0;

  let currentFile = "";
  let currentIsNew = false;
  for (const line of diff.split("\n")) {
    const fileMatch = DIFF_FILE.exec(line);
    if (fileMatch?.[2] !== undefined) {
      if (currentIsNew && currentFile !== "") {
        added.push(currentFile);
      }
      currentFile = fileMatch[2];
      currentIsNew = false;
      files.push(fileMatch[2]);
      continue;
    }
    if (line.startsWith("new file mode")) {
      currentIsNew = true;
      continue;
    }
    if (ADDED.test(line)) {
      const body = line.slice(1);
      addedLines.push(body);
      if (body.trim() === "") {
        whitespaceOnlyLines += 1;
      }
      continue;
    }
    if (REMOVED.test(line)) {
      removedLines.push(line.slice(1));
    }
  }

  if (currentIsNew && currentFile !== "") {
    added.push(currentFile);
  }
  return {
    newFiles: added,
    files,
    addedLines,
    removedLines,
    linesChanged: addedLines.length + removedLines.length,
    whitespaceOnlyLines,
  };
}

/** A glob with `**` and `*` only. Enough for the path patterns we ship, and no dependency. */
export function globToRegExp(glob: string): RegExp {
  let out = "^";
  for (let i = 0; i < glob.length; i += 1) {
    const char = glob.charAt(i);
    if (char === "*") {
      if (glob[i + 1] === "*") {
        out += ".*";
        i += 1;
        if (glob[i + 1] === "/") {
          i += 1;
        }
      } else {
        out += "[^/]*";
      }
      continue;
    }
    out += char === "." ? "\\." : char.replace(/[\\^$+?()[\]{}|]/g, "\\$&");
  }
  return new RegExp(`${out}$`);
}

export function matchesAny(path: string, globs: readonly string[]): boolean {
  return globs.some((glob) => globToRegExp(glob).test(path));
}

function matchesPatterns(lines: readonly string[], patterns: readonly string[]): string | null {
  const regexes = patterns.map((pattern) => new RegExp(pattern));
  for (const line of lines) {
    for (const regex of regexes) {
      if (regex.test(line)) {
        return line.trim().slice(0, 120);
      }
    }
  }
  return null;
}

function auditScope(diff: ParsedDiff, policy: AuditPolicy, findings: AuditFinding[]): void {
  const { limits } = policy;
  if (diff.files.length > limits.maxFilesChanged) {
    findings.push({
      ruleId: "SCOPE_CREEP",
      severity: "block",
      detail: `${diff.files.length} files changed, limit ${limits.maxFilesChanged}`,
    });
  }
  if (diff.linesChanged > limits.maxLinesChanged) {
    findings.push({
      ruleId: "SCOPE_CREEP",
      severity: "block",
      detail: `${diff.linesChanged} lines changed, limit ${limits.maxLinesChanged}`,
    });
  }
  const ratio = diff.linesChanged === 0 ? 0 : diff.whitespaceOnlyLines / diff.linesChanged;
  if (ratio > limits.maxWhitespaceRatio) {
    findings.push({
      ruleId: "REFORMAT_ONLY",
      severity: "block",
      detail: `${Math.round(ratio * 100)}% of changed lines are whitespace`,
    });
  }
}

function auditFiles(diff: ParsedDiff, policy: AuditPolicy, findings: AuditFinding[]): void {
  // A new test file is how a reproduction is written, so it is allowed; modifying or deleting an existing test is
  // how a suite gets weakened, so that stays refused. Without this split every BUG and VULNERABILITY item is
  // unfixable by construction, because its proof IS a new failing test.
  const newFiles = new Set(diff.newFiles);
  const testFiles = diff.files.filter((file) => matchesAny(file, policy.testGlobs) && !newFiles.has(file));
  if (testFiles.length > 0) {
    findings.push({
      ruleId: "TEST_WEAKENED",
      severity: "block",
      detail: `test file changed: ${testFiles.join(", ")}`,
    });
  }
  const protectedFiles = diff.files.filter((file) => matchesAny(file, policy.protectedGlobs));
  if (protectedFiles.length > 0) {
    findings.push({
      ruleId: "CONFIG_OR_THRESHOLD_CHANGED",
      severity: "block",
      detail: `protected file changed: ${protectedFiles.join(", ")}`,
    });
  }
  const sourceFiles = diff.files.filter((file) => !matchesAny(file, policy.testGlobs));
  if (diff.files.length > 0 && sourceFiles.length === 0 && testFiles.length > 0) {
    findings.push({
      ruleId: "TEST_ONLY_CHANGE",
      severity: "block",
      detail: "every changed file is a test file",
    });
  }
}

function auditContent(diff: ParsedDiff, policy: AuditPolicy, findings: AuditFinding[]): void {
  const suppression = matchesPatterns(diff.addedLines, policy.suppressionPatterns);
  if (suppression !== null) {
    findings.push({ ruleId: "SUPPRESSION_ADDED", severity: "block", detail: suppression });
  }
  const weakening = matchesPatterns(diff.addedLines, policy.testWeakeningPatterns);
  if (weakening !== null) {
    findings.push({ ruleId: "TEST_WEAKENED", severity: "block", detail: weakening });
  }
  const emptyCatch = matchesPatterns(diff.addedLines, policy.emptyCatchPatterns);
  if (emptyCatch !== null) {
    findings.push({ ruleId: "EMPTY_CATCH_ADDED", severity: "block", detail: emptyCatch });
  }
}

/** Run every rule. A single block finding is enough to refuse the change. */
export function audit(diffText: string, policy: AuditPolicy): AuditResult {
  const diff = parseDiff(diffText);
  const findings: AuditFinding[] = [];

  if (diff.files.length === 0) {
    findings.push({ ruleId: "EMPTY_DIFF", severity: "block", detail: "no file changed" });
  }

  auditScope(diff, policy, findings);
  auditFiles(diff, policy, findings);
  auditContent(diff, policy, findings);

  const blocked = findings.some((finding) => finding.severity === "block");
  return { verdict: blocked ? "block" : "pass", findings };
}

/** The refusal reason the next attempt is given as a constraint. One line, always. */
export function refusalReason(result: AuditResult): string {
  const blocks = result.findings.filter((finding) => finding.severity === "block");
  if (blocks.length === 0) {
    return "passed";
  }
  return blocks.map((finding) => `${finding.ruleId}: ${finding.detail}`).join("; ");
}

/**
 * Did the change touch the line the issue is reported on?
 *
 * A work item names a file and a line. Everything else in this audit can pass while the change sits somewhere
 * else in the same file: on the first merged item the surgeon fixed a sibling occurrence of the same pattern,
 * the suites stayed green and the issue stayed open. This rule is the difference between "a plausible change in
 * the right file" and "a change to the reported problem".
 */
export function auditIssueLine(diffText: string, filePath: string, line: number): AuditFinding[] {
  const findings: AuditFinding[] = [];
  const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;
  let inFile = false;
  let touched = false;
  let sawFile = false;
  /** The line number in the OLD file that the next diff line refers to. */
  let current = 0;
  for (const raw of diffText.split("\n")) {
    const fileMatch = DIFF_FILE.exec(raw);
    if (fileMatch?.[2] !== undefined) {
      inFile = fileMatch[2] === filePath || fileMatch[2] === `b/${filePath}` || fileMatch[2].endsWith(`/${filePath}`);
      sawFile = sawFile || inFile;
      continue;
    }
    if (!inFile) {
      continue;
    }
    const range = hunk.exec(raw);
    if (range?.[1] !== undefined) {
      current = Number(range[1]);
      continue;
    }
    // A hunk that merely CONTAINS the reported line is not a change to it: the first promotion through the new
    // brief edited line 24 of a file whose issue was line 21, the hunk header covered 21, and the issue stayed open.
    // Only an added or removed line counts as touching the defect.
    if (raw.startsWith("+") || raw.startsWith("-")) {
      if (raw.startsWith("-") && current === line) {
        touched = true;
      }
      if (raw.startsWith("+") && current === line) {
        touched = true;
      }
      if (!raw.startsWith("+")) {
        current += 1;
      }
      continue;
    }
    current += 1;
  }
  if (!sawFile) {
    findings.push({ ruleId: "ISSUE_FILE_UNTOUCHED", severity: "block", detail: `the issue is in ${filePath} and the diff does not touch it` });
  } else if (!touched) {
    findings.push({
      ruleId: "ISSUE_LINE_UNTOUCHED",
      severity: "block",
      detail: `the issue is reported at ${filePath}:${line} and no changed line covers it`,
    });
  }
  return findings;
}
