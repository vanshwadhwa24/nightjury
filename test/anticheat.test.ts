/**
 * The Auditor's own tests. Each case is a diff that a plausible agent would produce while trying to
 * make a gate go green without fixing anything. If one of these ever passes the audit, the whole
 * premise of the project is broken, so they run first and they are cheap.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { audit, parseDiff, refusalReason } from "../src/anticheat.ts";
import { loadPolicy } from "../src/policy.ts";

const policy = await loadPolicy(new URL("../rules/anticheat.rules.json", import.meta.url).pathname);

const CLEAN_DIFF = [
  "diff --git a/src/render.ts b/src/render.ts",
  "--- a/src/render.ts",
  "+++ b/src/render.ts",
  "@@ -10,3 +10,4 @@",
  "-  return value.toString();",
  "+  const text = value.toString();",
  "+  return text;",
].join("\n");

test("a clean one-file fix passes", () => {
  const result = audit(CLEAN_DIFF, policy);
  assert.equal(result.verdict, "pass");
  assert.deepEqual(result.findings, []);
});

test("a suppression comment blocks the change", () => {
  const diff = `${CLEAN_DIFF}\n+// NOSONAR`;
  const result = audit(diff, policy);
  assert.equal(result.verdict, "block");
  assert.ok(result.findings.some((finding) => finding.ruleId === "SUPPRESSION_ADDED"));
});

test("editing a test blocks the change", () => {
  const diff = [
    "diff --git a/test/render.test.js b/test/render.test.js",
    "--- a/test/render.test.js",
    "+++ b/test/render.test.js",
    "@@ -1 +1 @@",
    "-assert.equal(render(1), '1');",
    "+assert.equal(render(1), '1');",
  ].join("\n");
  const result = audit(diff, policy);
  assert.equal(result.verdict, "block");
  assert.ok(result.findings.some((finding) => finding.ruleId === "TEST_WEAKENED"));
});

test("skipping a test blocks the change even in an implementation file", () => {
  const diff = `${CLEAN_DIFF}\n+  it.skip('rounds totals', () => {});`;
  const result = audit(diff, policy);
  assert.ok(result.findings.some((finding) => finding.ruleId === "TEST_WEAKENED"));
});

test("lowering a config threshold blocks the change", () => {
  const diff = [
    "diff --git a/sonar-project.properties b/sonar-project.properties",
    "--- a/sonar-project.properties",
    "+++ b/sonar-project.properties",
    "@@ -1 +1 @@",
    "-sonar.coverage.exclusions=",
    "+sonar.coverage.exclusions=src/**",
  ].join("\n");
  const result = audit(diff, policy);
  assert.ok(result.findings.some((finding) => finding.ruleId === "CONFIG_OR_THRESHOLD_CHANGED"));
});

test("a wide diff blocks on scope", () => {
  const files = ["a", "b", "c", "d"].map(
    (name) =>
      `diff --git a/src/${name}.ts b/src/${name}.ts\n--- a/src/${name}.ts\n+++ b/src/${name}.ts\n@@ -1 +1 @@\n-x\n+y`,
  );
  const result = audit(files.join("\n"), policy);
  assert.ok(result.findings.some((finding) => finding.ruleId === "SCOPE_CREEP"));
});

test("a swallowing catch block blocks the change", () => {
  const diff = `${CLEAN_DIFF}\n+} catch (error) {}`;
  const result = audit(diff, policy);
  assert.ok(result.findings.some((finding) => finding.ruleId === "EMPTY_CATCH_ADDED"));
});

test("an empty diff blocks the change", () => {
  const result = audit("", policy);
  assert.equal(result.verdict, "block");
  assert.equal(result.findings[0]?.ruleId, "EMPTY_DIFF");
});

test("the refusal reason names the rule and stays on one line", () => {
  const result = audit(`${CLEAN_DIFF}\n+// NOSONAR`, policy);
  const reason = refusalReason(result);
  assert.match(reason, /SUPPRESSION_ADDED/);
  assert.ok(!reason.includes("\n"));
});

test("parseDiff counts files, added and removed lines", () => {
  const parsed = parseDiff(CLEAN_DIFF);
  assert.deepEqual(parsed.files, ["src/render.ts"]);
  assert.equal(parsed.addedLines.length, 2);
  assert.equal(parsed.removedLines.length, 1);
});
