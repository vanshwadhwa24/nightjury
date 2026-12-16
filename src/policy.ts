/**
 * Loads the rule set the Auditor runs. The rules live in `rules/anticheat.rules.json` rather than in
 * code so that a reviewer can read what the crew refuses without reading TypeScript, and so that the
 * morning report can name a rule id that a human can look up.
 */

import { readFile } from "node:fs/promises";

import type { AuditPolicy } from "./anticheat.ts";

interface RulesFile {
  readonly limits?: Partial<AuditPolicy["limits"]>;
  readonly test_globs?: readonly string[];
  readonly protected_globs?: readonly string[];
  readonly rules?: readonly {
    readonly id?: string;
    readonly patterns?: readonly string[];
    readonly patterns_added?: readonly string[];
  }[];
}

function patternsFor(rules: RulesFile["rules"], id: string): readonly string[] {
  const rule = (rules ?? []).find((candidate) => candidate.id === id);
  if (rule === undefined) {
    return [];
  }
  return [...(rule.patterns ?? []), ...(rule.patterns_added ?? [])];
}

export async function loadPolicy(path: string): Promise<AuditPolicy> {
  const parsed = JSON.parse(await readFile(path, "utf8")) as RulesFile;
  return {
    limits: {
      maxFilesChanged: parsed.limits?.maxFilesChanged ?? 3,
      maxLinesChanged: parsed.limits?.maxLinesChanged ?? 60,
      maxWhitespaceRatio: parsed.limits?.maxWhitespaceRatio ?? 0.3,
    },
    testGlobs: parsed.test_globs ?? [],
    protectedGlobs: parsed.protected_globs ?? [],
    suppressionPatterns: patternsFor(parsed.rules, "SUPPRESSION_ADDED"),
    testWeakeningPatterns: patternsFor(parsed.rules, "TEST_WEAKENED"),
    emptyCatchPatterns: patternsFor(parsed.rules, "EMPTY_CATCH_ADDED"),
  };
}
