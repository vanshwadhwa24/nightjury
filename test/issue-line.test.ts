import assert from "node:assert/strict";
import { test } from "node:test";

import { auditIssueLine } from "../src/anticheat.ts";

const diffAtLine45 = `diff --git a/src/rules.ts b/src/rules.ts
index 16829144..7c5d869d 100644
--- a/src/rules.ts
+++ b/src/rules.ts
@@ -45,7 +45,7 @@ export const other = {
   codeRemoveIndent: /^(?: {0,3}\\t| {1,4})/gm,
-  listInterruptsParagraph: /^ {0,3}(?:[*+-]|0{0,8}1[.)])[ \\t]+[^ \\t\\n]/,
+  listInterruptsParagraph: /^ {0,3}(?:[*+-]|(?:0{0,8}1[.)]))[ \\t]+[^ \\t\\n]/,
   indentCodeCompensation: /^( {1,3})(?:\\x60{3}|~{3})/,
`;

const diffAtLine131 = `diff --git a/src/rules.ts b/src/rules.ts
--- a/src/rules.ts
+++ b/src/rules.ts
@@ -128,7 +128,7 @@ export const other = {
   // one context line so the changed line below is the reported line 131, as in the real diff
   nestedContainerMarkers: /^(?: {0,3}(?:(?:[*+-]|\\d{1,9}[.)])[ \\t]+|>[ \\t]?))+/,
-  listTextInterrupt: /^(?:[><])|\\|/,
+  listTextInterrupt: /^(?:(?:[><])|\\|)/,
`;

test("a change at another line of the right file is refused", () => {
  const findings = auditIssueLine(diffAtLine45, "src/rules.ts", 131);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.ruleId, "ISSUE_LINE_UNTOUCHED");
});

test("a change covering the reported line passes", () => {
  assert.deepEqual(auditIssueLine(diffAtLine131, "src/rules.ts", 131), []);
});

test("a change in another file is refused", () => {
  const findings = auditIssueLine(diffAtLine45, "src/other.ts", 45);
  assert.equal(findings[0]?.ruleId, "ISSUE_FILE_UNTOUCHED");
});
