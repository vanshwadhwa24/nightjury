import assert from "node:assert/strict";
import { test } from "node:test";

import { gateCheck, judge, type JudgeInput } from "../src/judge.ts";

const base: JudgeInput = {
  workItem: {
    id: "item",
    targetRepo: "owner/repo",
    ruleKey: "typescript:S5850",
    ruleName: "rule",
    severity: "MAJOR",
    issueType: "CODE_SMELL",
    filePath: "src/rules.ts",
    lineRange: "131",
    issueMessage: "group the alternation",
    selectionReason: "test",
    acceptanceCriteria: "the issue closes",
    issueKeys: ["k1"],
    baseSha: "6821a85",
    sonarProjectKey: "owner_repo",
    allowedPaths: ["src/rules.ts"],
    maxAttempts: 3,
  },
  attempt: 1,
  commitSha: "aaaa1111",
  auditFindings: [],
  policyStatus: "passed",
  parentRun: { command: "npm test", exitCode: 0, passed: true, summary: "green" },
  childRun: { command: "npm test", exitCode: 0, passed: true, summary: "green" },
  prosecutorVerdict: "not_broken",
  prosecutorDetail: "test passed",
  gateStatus: "OK",
};

test("an OK about another commit does not pass", () => {
  const check = gateCheck({ ...base, gateAnalysedSha: "bbbb2222" });
  assert.equal(check.status, "failed");
});

test("an OK with no analysed commit does not pass", () => {
  assert.equal(gateCheck({ ...base, gateAnalysedSha: null }).status, "failed");
  assert.equal(gateCheck({ ...base }).status, "failed");
});

test("an OK about this commit passes", () => {
  assert.equal(gateCheck({ ...base, gateAnalysedSha: "aaaa1111" }).status, "passed");
});

test("an inconclusive prosecutor blocks promotion even with a good gate", () => {
  const verdict = judge({ ...base, gateAnalysedSha: "aaaa1111", prosecutorVerdict: "inconclusive" });
  assert.equal(verdict.promoted, false);
  assert.match(verdict.refusal ?? "", /prosecution/);
});

test("no_refutation is a refusal, not a pass", () => {
  const verdict = judge({ ...base, gateAnalysedSha: "aaaa1111", prosecutorVerdict: "no_refutation" });
  assert.equal(verdict.promoted, false);
});
