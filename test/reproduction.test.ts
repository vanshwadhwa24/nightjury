import assert from "node:assert/strict";
import { test } from "node:test";

import { reproductionCheck, type JudgeInput } from "../src/judge.ts";

const base: JudgeInput = {
  workItem: {
    id: "item",
    targetRepo: "owner/repo",
    ruleKey: "javascript:S5332",
    ruleName: "http",
    severity: "MAJOR",
    issueType: "VULNERABILITY",
    filePath: "lib/x.js",
    lineRange: "10",
    issueMessage: "use https",
    selectionReason: "test",
    acceptanceCriteria: "the issue closes",
    issueKeys: ["k1"],
    baseSha: "abc",
    sonarProjectKey: "owner_repo",
    allowedPaths: ["lib/x.js"],
    maxAttempts: 3,
  },
  attempt: 1,
  commitSha: "aaaa1111",
  auditFindings: [],
  policyStatus: "passed",
  parentRun: { command: "npm test", exitCode: 0, passed: true, summary: "green" },
  childRun: { command: "npm test", exitCode: 0, passed: true, summary: "green" },
  prosecutorVerdict: "not_broken",
  prosecutorDetail: "",
  gateStatus: "OK",
};

test("a vulnerability with no reproduction fails", () => {
  assert.equal(reproductionCheck(base).status, "failed");
});

test("a reproduction that is red on the parent and green on the change passes", () => {
  const check = reproductionCheck({ ...base, reproduction: { files: ["test/x.test.js"], parentExit: 1, childExit: 0 } });
  assert.equal(check.status, "passed");
});

test("a reproduction that is green on the parent proves nothing", () => {
  const check = reproductionCheck({ ...base, reproduction: { files: ["test/x.test.js"], parentExit: 0, childExit: 0 } });
  assert.equal(check.status, "failed");
});

test("a code smell is judged on the child suite alone", () => {
  const smell = { ...base, workItem: { ...base.workItem, issueType: "CODE_SMELL" as const } };
  assert.equal(reproductionCheck(smell).status, "passed");
});
