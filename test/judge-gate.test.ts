import assert from "node:assert/strict";
import { test } from "node:test";

import { gateCheck, judge, prosecutionPasses, type JudgeInput } from "../src/judge.ts";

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

test("no_refutation may promote a code smell, recorded as unrefuted rather than tested", () => {
  const verdict = judge({ ...base, gateAnalysedSha: "aaaa1111", prosecutorVerdict: "no_refutation" });
  assert.equal(verdict.promoted, true);
  const check = verdict.checks.find((c) => c.id === "prosecution");
  assert.ok(check?.assertions.some((line) => line.includes("unrefuted")));
});

test("no_refutation cannot promote a bug or a vulnerability", () => {
  for (const issueType of ["BUG", "VULNERABILITY"] as const) {
    const verdict = judge({
      ...base,
      workItem: { ...base.workItem, issueType },
      gateAnalysedSha: "aaaa1111",
      prosecutorVerdict: "no_refutation",
    });
    assert.equal(verdict.promoted, false, issueType);
    assert.match(verdict.refusal ?? "", /prosecution/);
  }
});

test("a written test that held is recorded as tested, not unrefuted", () => {
  const verdict = judge({ ...base, gateAnalysedSha: "aaaa1111", prosecutorVerdict: "not_broken" });
  const check = verdict.checks.find((c) => c.id === "prosecution");
  assert.ok(check?.assertions.some((line) => line.includes("survived an executed test")));
});

test("only a verdict the judge can accept is worth a pull request", () => {
  // The publisher used to exclude only "broken", so an inconclusive attempt opened a pull request that could
  // never merge. Twelve of those sat open on isTaxID.js on 19 December.
  assert.equal(prosecutionPasses("not_broken", "CODE_SMELL"), true);
  assert.equal(prosecutionPasses("not_broken", "BUG"), true);
  assert.equal(prosecutionPasses("no_refutation", "CODE_SMELL"), true);
  assert.equal(prosecutionPasses("no_refutation", "BUG"), false, "a bug needs a reproduction, not an excuse");
  assert.equal(prosecutionPasses("inconclusive", "CODE_SMELL"), false, "nobody attacked the change");
  assert.equal(prosecutionPasses("broken", "CODE_SMELL"), false);
});
