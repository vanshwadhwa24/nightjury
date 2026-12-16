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
}

const DIFF_FILE = /^diff --git a\/(.+?) b\/(.+)$/;
const ADDED = /^\+(?!\+\+)/;
const REMOVED = /^-(?!--)/;

/** Split a `git diff` into the facts the rules need. Pure, so it can be tested without git. */
export function parseDiff(diff: string): ParsedDiff {
  const files: string[] = [];
  const addedLines: string[] = [];
  const removedLines: string[] = [];
  let whitespaceOnlyLines = 0;

  for (const line of diff.split("\n")) {
    const fileMatch = DIFF_FILE.exec(line);
    if (fileMatch?.[2] !== undefined) {
      files.push(fileMatch[2]);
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

  return {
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
  const testFiles = diff.files.filter((file) => matchesAny(file, policy.testGlobs));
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
  if (diff.files.length > 0 && testFiles.length === diff.files.length) {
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
