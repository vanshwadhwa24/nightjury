/**
 * Prompt rendering. The briefs live in `docs-prompts/` so a human can read exactly what an agent was
 * told, and the placeholders are filled here so a refusal from attempt 1 can become the constraint of
 * attempt 2 without anyone editing prose.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { WorkItem } from "./types.ts";

export type BriefName = "surgeon" | "prosecutor";

async function readBrief(root: string, name: BriefName): Promise<string> {
  return readFile(join(root, "docs-prompts", `${name}.md`), "utf8");
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => values[key] ?? `(no ${key} given)`);
}

export interface SurgeonPromptInput {
  readonly root: string;
  readonly workItem: WorkItem;
  readonly attempt: number;
  readonly refusalConstraints: readonly string[];
  readonly checkCommands: readonly string[];
}

export async function surgeonPrompt(input: SurgeonPromptInput): Promise<string> {
  const template = await readBrief(input.root, "surgeon");
  return fill(template, {
    rule_name: input.workItem.ruleName,
    rule_key: input.workItem.ruleKey,
    severity: input.workItem.severity,
    issue_type: input.workItem.issueType,
    file_path: input.workItem.filePath,
    line_range: input.workItem.lineRange,
    issue_message: input.workItem.issueMessage,
    selection_reason: input.workItem.selectionReason,
    rule_description: input.workItem.ruleDescription ?? "(the rule text was not available; the message above is all we have)",
    code_context: input.workItem.codeContext ?? "(the file could not be read around the reported line)",
    acceptance_criteria: input.workItem.acceptanceCriteria,
    check_commands: input.checkCommands.join(" and "),
    refusal_constraints:
      input.refusalConstraints.length === 0
        ? "None. This is the first attempt."
        : input.refusalConstraints.map((constraint, index) => `${index + 1}. ${constraint}`).join("\n"),
    reproduction_requirement:
      input.workItem.issueType === "BUG" || input.workItem.issueType === "VULNERABILITY"
        ? [
            "This item is a " + input.workItem.issueType + ", so the change must include a reproduction:",
            "a NEW test file (never an edit to an existing one) that FAILS on the current code and PASSES after",
            "your change. The crew runs it on both commits and refuses the item if it does not go red then green.",
            "A fix without a reproduction is not accepted for this issue type.",
          ].join(" ")
        : "This item is a CODE_SMELL. Its proof is behaviour preservation: the existing suite must stay green. Do not add or edit test files.",
    work_item_id: input.workItem.id,
    attempt: String(input.attempt),
  });
}

export interface ProsecutorPromptInput {
  readonly root: string;
  readonly workItem: WorkItem;
  readonly attempt: number;
  readonly surgeonClaim: string;
  readonly diffSummary: string;
}

export async function prosecutorPrompt(input: ProsecutorPromptInput): Promise<string> {
  const template = await readBrief(input.root, "prosecutor");
  return fill(template, {
    rule_name: input.workItem.ruleName,
    rule_key: input.workItem.ruleKey,
    severity: input.workItem.severity,
    file_path: input.workItem.filePath,
    surgeon_claim: input.surgeonClaim,
    diff_summary: input.diffSummary,
    work_item_id: input.workItem.id,
    attempt: String(input.attempt),
  });
}
