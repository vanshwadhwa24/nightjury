/**
 * The Judge. It does not trust a claim from any agent: it takes the four checks it can verify itself,
 * builds the receipt from them, and refuses to promote unless every one of them passed and Omega's own
 * validator agrees with the receipt.
 */

import { buildReceipt, type ProofCheck, type ProofReceipt } from "./omega.ts";
import type { TestRun, WorkItem } from "./types.ts";

export interface JudgeInput {
  readonly workItem: WorkItem;
  readonly attempt: number;
  readonly commitSha: string;
  readonly auditFindings: readonly string[];
  readonly policyStatus: "passed" | "blocked";
  readonly parentRun: TestRun;
  readonly childRun: TestRun;
  readonly prosecutorVerdict: "broken" | "not_broken" | "inconclusive" | "no_refutation";
  readonly prosecutorDetail: string;
  readonly gateStatus: string;
  /** The commit SonarQube analysed. An OK about another revision is not an OK about this one. */
  readonly gateAnalysedSha?: string | null;
  /** For a BUG or a VULNERABILITY: the new test executed on both commits. */
  readonly reproduction?: { files: string[]; parentExit: number; childExit: number } | undefined;
}

export interface Judgement {
  readonly receipt: ProofReceipt;
  readonly checks: readonly ProofCheck[];
  readonly promoted: boolean;
  readonly refusal: string | null;
}

/** For a bug or a vulnerability the fix must reproduce: red on the parent, green on the child. */
export function auditCheck(input: JudgeInput): ProofCheck {
  const clean = input.auditFindings.length === 0 && input.policyStatus === "passed";
  return {
    id: "anti-cheat",
    status: clean ? "passed" : "failed",
    assertions: clean
      ? ["no anti-cheat rule fired", "omega patch policy passed"]
      : [...input.auditFindings, `omega patch policy: ${input.policyStatus}`],
  };
}

export function reproductionCheck(input: JudgeInput): ProofCheck {
  const needsReproduction = input.workItem.issueType === "BUG" || input.workItem.issueType === "VULNERABILITY";
  if (!needsReproduction) {
    return {
      id: "reproduction",
      status: input.childRun.passed ? "passed" : "failed",
      assertions: [`child suite: ${input.childRun.passed ? "green" : "red"}`, input.childRun.summary.slice(0, 200)],
    };
  }
  const reproduction = input.reproduction;
  if (reproduction === undefined) {
    return {
      id: "reproduction",
      status: "failed",
      assertions: [`${input.workItem.issueType} needs a new test that fails on the parent and passes on the change`, "none was executed"],
    };
  }
  const redThenGreen = reproduction.parentExit !== 0 && reproduction.childExit === 0;
  return {
    id: "reproduction",
    status: redThenGreen ? "passed" : "failed",
    assertions: [
      `new test: ${reproduction.files.join(", ")}`,
      `parent exit ${reproduction.parentExit} (must be non-zero)`,
      `change exit ${reproduction.childExit} (must be zero)`,
    ],
  };
}

export type ProsecutorVerdict = JudgeInput["prosecutorVerdict"];

/**
 * Whether this verdict can pass the prosecution check.
 *
 * Exported because it decides two things, not one: the judge's own check, and whether an attempt is worth a pull
 * request at all. Those drifted apart once - the publisher only excluded "broken", so an `inconclusive` attempt
 * (nobody attacked the change) still opened a pull request that could never merge, and twelve of those on one file
 * were left open on the fork on 19 December.
 */
export function prosecutionPasses(verdict: ProsecutorVerdict, issueType: WorkItem["issueType"]): boolean {
  return verdict === "not_broken" || (verdict === "no_refutation" && issueType === "CODE_SMELL");
}

export function prosecutorCheck(input: JudgeInput): ProofCheck {
  // Two outcomes can pass, and they are recorded as different claims:
  // - `not_broken`: a test was written, executed against the change, and it held;
  // - `no_refutation`: the prosecutor tried, could not construct a failing test, and said why in one line.
  // `inconclusive` (wrote nothing, or the environment stopped it) still fails: nobody attacked the change at all.
  // A code smell is a matter of shape, and its proof is behaviour preservation: green suite, clean audit, gate OK,
  // and a prosecutor that tried and said why it could not refute. A bug or a vulnerability is different - a
  // reproduction exists to be found, and "I could not think of a test" is exactly the claim this project distrusts.
  // Those two need a real, executed refutation attempt, never a written excuse.
  const excusable = input.workItem.issueType === "CODE_SMELL";
  const status = prosecutionPasses(input.prosecutorVerdict, input.workItem.issueType) ? "passed" : "failed";
  return {
    id: "prosecution",
    status,
    assertions: [
      `verdict: ${input.prosecutorVerdict}`,
      input.prosecutorVerdict === "no_refutation"
        ? excusable
          ? "unrefuted: no test was written, the prosecutor said why (code smell: behaviour preservation is the proof)"
          : `unrefuted is not enough for ${input.workItem.issueType}: a reproduction must be found and executed`
        : "the change survived an executed test",
      input.prosecutorDetail.slice(0, 300),
    ],
  };
}

export function gateCheck(input: JudgeInput): ProofCheck {
  const own = input.gateAnalysedSha !== undefined && input.gateAnalysedSha !== null && input.gateAnalysedSha === input.commitSha;
  const status = input.gateStatus === "OK" && own ? "passed" : "failed";
  return {
    id: "sonarqube-gate",
    status,
    assertions: [
      `gate status: ${input.gateStatus}`,
      `analysed commit: ${input.gateAnalysedSha ?? "unknown"}${own ? "" : ` (attempt is ${input.commitSha})`}`,
      "NONE is not a pass, and an OK about another commit is not a pass either",
    ],
  };
}

/** Every check, the derived receipt, and the refusal reason when it does not hold. */
export function judge(input: JudgeInput): Judgement {
  const checks = [auditCheck(input), reproductionCheck(input), prosecutorCheck(input), gateCheck(input)];
  const receipt = buildReceipt({
    surface: "nightjury-attempt",
    subjectKind: "patch",
    subjectId: input.workItem.id,
    subjectRef: input.commitSha,
    checks,
    metrics: {
      attempt: input.attempt,
      input_tokens: 0,
      output_tokens: 0,
    },
  });

  const failed = checks.filter((check) => check.status === "failed");
  const promoted = failed.length === 0;
  return {
    receipt,
    checks,
    promoted,
    refusal: promoted ? null : failed.map((check) => `${check.id}: ${check.assertions[0] ?? "failed"}`).join("; "),
  };
}
