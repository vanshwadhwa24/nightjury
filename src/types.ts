/**
 * The shapes the crew passes between its stages. Every field here exists because a later stage
 * refuses to act without it: the Judge cannot promote a patch it cannot tie to a base commit, and
 * the Scribe cannot report a refusal without the rule that caused it.
 */

export type IssueType = "BUG" | "VULNERABILITY" | "CODE_SMELL" | "SECURITY_HOTSPOT";

export interface WorkItem {
  readonly id: string;
  readonly targetRepo: string;
  readonly baseSha: string;
  readonly sonarProjectKey: string;
  readonly issueKeys: readonly string[];
  readonly ruleKey: string;
  readonly ruleName: string;
  readonly issueType: IssueType;
  readonly severity: string;
  readonly filePath: string;
  readonly lineRange: string;
  readonly issueMessage: string;
  readonly allowedPaths: readonly string[];
  readonly acceptanceCriteria: string;
  readonly selectionReason: string;
  /** The rule's own description, from SonarQube, so the brief is not a guess from one line of English. */
  readonly ruleDescription?: string;
  /** The lines around the reported one, so the change is made with the surrounding code in view. */
  readonly codeContext?: string;
  /**
   * Open findings in this item's file at pick time. A file with more findings than the ladder has attempts cannot
   * converge by retrying the same line, so the ladder stops after the first refusal there.
   */
  readonly fileFindingCount?: number | undefined;
  readonly maxAttempts: number;
}

/** One refusal from the deterministic anti-cheat pass. No model is involved in producing this. */
export interface AuditFinding {
  readonly ruleId: string;
  readonly severity: "block" | "warn";
  readonly detail: string;
}

export interface AuditResult {
  readonly verdict: "pass" | "block";
  readonly findings: readonly AuditFinding[];
}

/** What a test run looked like. Produced by running the command, never by asking a model. */
export interface TestRun {
  readonly command: string;
  readonly exitCode: number;
  readonly passed: boolean;
  readonly summary: string;
}

export type LedgerEvent =
  | "scouted"
  | "attempt_started"
  | "surgeon_finished"
  | "capacity_exhausted"
  | "audit_failed"
  | "audit_passed"
  | "prosecuted"
  | "published"
  | "reproduction_failed"
  | "reproduction_passed"
  | "gate_failed"
  | "gate_passed"
  | "promoted"
  | "reverted"
  | "parked"
  | "crash"
  | "resumed"
  | "run_finished";

export type LedgerActor =
  | "scout"
  | "surgeon"
  | "auditor"
  | "prosecutor"
  | "publisher"
  | "judge"
  | "scribe"
  | "supervisor";

export interface LedgerEntryInput {
  readonly runId: string;
  readonly workItemId: string;
  readonly attempt: number;
  readonly event: LedgerEvent;
  readonly actor: LedgerActor;
  readonly reason: string;
  readonly baseSha?: string | undefined;
  readonly commitSha?: string | undefined;
  readonly patchRecordId?: string | undefined;
  readonly proofRecordId?: string | undefined;
  readonly tirionSessionId?: string | undefined;
  readonly ruleIds?: readonly string[] | undefined;
  readonly costUsd?: number | undefined;
}

export interface LedgerEntry extends LedgerEntryInput {
  readonly seq: number;
  readonly ts: string;
  readonly prevHash: string;
  readonly hash: string;
}
