/**
 * The Scout's judgement, in code where it can be tested. Which SonarQube issues are worth a night:
 * source files only, bugs and vulnerabilities before smells, cheap to verify, and never a rule the
 * anti-cheat pass would refuse to touch anyway.
 */

import type { SonarIssue } from "./sonar.ts";
import type { IssueType, WorkItem } from "./types.ts";

/** Rules and paths that cannot produce a reviewable change, so they are not work items. */
const UNTOUCHABLE_RULE_PREFIXES = ["githubactions:", "Web:", "jssecurity:"];
const UNTOUCHABLE_PATH_PREFIXES = [
  ".github/",
  "docs/",
  "dev/",
  "bin/",
  "man/",
  // Build output and vendored code. moment ships `min/moment-with-locales.js` and 96 of its findings are in that
  // one generated file: a "fix" there is a diff to a bundle nobody maintains, and the next build erases it.
  "min/",
  "dist/",
  "build/",
  "vendor/",
  "coverage/",
  "node_modules/",
];

export function isTouchable(issue: SonarIssue): boolean {
  const path = componentPath(issue);
  if (path === "") {
    return false;
  }
  if (UNTOUCHABLE_PATH_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return false;
  }
  if (UNTOUCHABLE_RULE_PREFIXES.some((prefix) => issue.rule.startsWith(prefix))) {
    return false;
  }
  return path.startsWith("src/");
}

export function componentPath(issue: SonarIssue): string {
  const separator = issue.component.indexOf(":");
  return separator === -1 ? "" : issue.component.slice(separator + 1);
}

/**
 * How editable a rule's fix is, judged from what the crew has actually managed.
 *
 * This is a planner heuristic, not a difficulty guess: the night has a fixed number of model calls, and an item
 * whose fix is one mechanical edit returns a closed issue for the same spend as one where the model writes a
 * confident report and no file. The scores are earned - S6861 closed on the first attempt with a one-line change,
 * while S8786 (regex runtime) has twice produced a correct description and an empty diff.
 *
 * A rule that is not listed scores 0: unknown, not bad. The scout still takes it when nothing better is queued.
 */
const RULE_EDITABILITY: Record<string, { score: number; note: string }> = {
  "typescript:S6861": { score: 3, note: "closed on the first attempt: export let -> export const" },
  "typescript:S2310": { score: 1, note: "mechanical only when the counter is not part of the loop's logic" },
  "typescript:S5850": { score: 1, note: "alternation rewrite; needs a reproduction, which the model has not produced" },
  "typescript:S8786": { score: -2, note: "regex runtime: two attempts produced a description and an empty diff" },
};

/** Higher is better. Used by the scout after type and severity, before file breadth. */
export function editability(ruleKey: string): number {
  return RULE_EDITABILITY[ruleKey]?.score ?? 0;
}

/** The reason a rule was ranked where it was, for the morning report. */
export function editabilityNote(ruleKey: string): string {
  return RULE_EDITABILITY[ruleKey]?.note ?? "no track record on this rule yet";
}

const TYPE_WEIGHT: Record<string, number> = { BUG: 0, VULNERABILITY: 1, CODE_SMELL: 2, SECURITY_HOTSPOT: 3 };
const SEVERITY_WEIGHT: Record<string, number> = { BLOCKER: 0, CRITICAL: 1, MAJOR: 2, MINOR: 3, INFO: 4 };

/** Lower is better. Bugs first, then severity, then the files that already carry several issues. */
/** How much a path is worth ranking on: shipped code, then anything else, then examples. */
function sourceWeight(issue: SonarIssue): number {
  const path = componentPath(issue);
  if (path.startsWith("src/") || path.startsWith("lib/")) return 2;
  if (path.startsWith("examples/") || path.startsWith("test/")) return 0;
  return 1;
}

export function rank(issues: readonly SonarIssue[]): readonly SonarIssue[] {
  const perFile = new Map<string, number>();
  for (const issue of issues) {
    const path = componentPath(issue);
    perFile.set(path, (perFile.get(path) ?? 0) + 1);
  }
  return [...issues].sort((a, b) => {
    const typeDelta = (TYPE_WEIGHT[a.type] ?? 9) - (TYPE_WEIGHT[b.type] ?? 9);
    if (typeDelta !== 0) {
      return typeDelta;
    }
    const severityDelta = (SEVERITY_WEIGHT[a.severity] ?? 9) - (SEVERITY_WEIGHT[b.severity] ?? 9);
    if (severityDelta !== 0) {
      return severityDelta;
    }
    const editableDelta = editability(b.rule) - editability(a.rule);
    if (editableDelta !== 0) {
      return editableDelta;
    }
    // Library code before examples. The crew closed five issues in express's `examples/` on 17 Dec, and every one
    // of them was real, but "we fixed the example" is a weaker thing to show than the same fix in the code the
    // package actually ships. A same-shaped item in `src/` or `lib/` is worth more for the same model call.
    const pathDelta = sourceWeight(b) - sourceWeight(a);
    if (pathDelta !== 0) {
      return pathDelta;
    }
    return (perFile.get(componentPath(b)) ?? 0) - (perFile.get(componentPath(a)) ?? 0);
  });
}

export interface WorkItemContext {
  readonly targetRepo: string;
  readonly baseSha: string;
  readonly sonarProjectKey: string;
  readonly issueType: IssueType;
  readonly acceptanceCriteria: string;
  readonly fileFindingCount?: number | undefined;
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

/** Turn one issue into a bounded work item. One issue, one file, three attempts at most. */
export function toWorkItem(issue: SonarIssue, context: WorkItemContext): WorkItem {
  const path = componentPath(issue);
  return {
    id: `${slug(issue.rule)}-${slug(path)}-${issue.line ?? 0}`,
    targetRepo: context.targetRepo,
    baseSha: context.baseSha,
    sonarProjectKey: context.sonarProjectKey,
    issueKeys: [issue.key],
    ruleKey: issue.rule,
    ruleName: issue.rule,
    issueType: context.issueType,
    severity: issue.severity,
    filePath: path,
    lineRange: issue.line === null ? "?" : String(issue.line),
    issueMessage: issue.message,
    allowedPaths: [path],
    acceptanceCriteria: context.acceptanceCriteria,
    selectionReason: `${issue.type} ${issue.severity} on ${path}; ${editabilityNote(issue.rule)}`,
    fileFindingCount: context.fileFindingCount,
    maxAttempts: 3,
  };
}
