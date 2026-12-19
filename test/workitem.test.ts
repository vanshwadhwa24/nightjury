/**
 * The Scout's selection rules, tested on the real shapes marked's issue list contains: workflow files,
 * docs, and source. If this drifts, every attempt starts on work the anti-cheat pass will refuse.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import type { SonarIssue } from "../src/sonar.ts";
import { componentPath, isTouchable, rank, toWorkItem } from "../src/workitem.ts";

function issue(overrides: Partial<SonarIssue>): SonarIssue {
  return {
    key: "AX1",
    rule: "javascript:S1854",
    type: "CODE_SMELL",
    severity: "MAJOR",
    component: "vanshwadhwa24_marked:src/helpers.ts",
    line: 12,
    message: "message",
    ...overrides,
  };
}

test("a source issue is touchable", () => {
  assert.equal(isTouchable(issue({})), true);
});

test("workflow and docs issues are not touchable", () => {
  assert.equal(isTouchable(issue({ component: "vanshwadhwa24_marked:.github/workflows/tests.yml" })), false);
  assert.equal(isTouchable(issue({ component: "vanshwadhwa24_marked:docs/demo/demo.js" })), false);
});

test("rules the anti-cheat pass cannot fix are not touchable", () => {
  assert.equal(isTouchable(issue({ rule: "githubactions:S6505" })), false);
  assert.equal(isTouchable(issue({ rule: "Web:InputWithoutLabelCheck" })), false);
});

test("componentPath strips the project prefix", () => {
  assert.equal(componentPath(issue({})), "src/helpers.ts");
});

test("bugs rank above smells, then by severity", () => {
  const ranked = rank([
    issue({ key: "a", type: "CODE_SMELL", severity: "BLOCKER" }),
    issue({ key: "b", type: "BUG", severity: "MINOR" }),
    issue({ key: "c", type: "BUG", severity: "CRITICAL" }),
  ]);
  assert.deepEqual(
    ranked.map((item) => item.key),
    ["c", "b", "a"],
  );
});

test("a work item is bounded to one file and three attempts", () => {
  const item = toWorkItem(issue({}), {
    targetRepo: "vanshwadhwa24/marked",
    baseSha: "abc123",
    sonarProjectKey: "vanshwadhwa24_marked",
    issueType: "CODE_SMELL",
    acceptanceCriteria: "issue closed and suite green",
  });
  assert.deepEqual(item.allowedPaths, ["src/helpers.ts"]);
  assert.equal(item.maxAttempts, 3);
  assert.equal(item.baseSha, "abc123");
});

test("the item carries how many findings its file has, so a crowded file is not retried three times", () => {
  const item = toWorkItem(issue({}), {
    targetRepo: "vanshwadhwa24/validator.js",
    baseSha: "abc123",
    sonarProjectKey: "vanshwadhwa24_validator.js",
    issueType: "CODE_SMELL",
    acceptanceCriteria: "issue closed and suite green",
    fileFindingCount: 66,
  });
  assert.equal(item.fileFindingCount, 66);
  assert.equal(item.maxAttempts, 3, "three attempts is still the ladder; the count is what stops it early");
});
