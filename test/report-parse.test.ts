/**
 * The surgeon's report, when the JSON it wrote is not valid JSON.
 *
 * Models put regexes into JSON strings and forget that `\.` is not a JSON escape, so a complete report can be
 * unparseable. The fields the auditor reads are recovered individually rather than the whole report being lost.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { parseReportedJson } from "../src/cli.ts";

test("a fenced, valid report is parsed", () => {
  const text = '```json\n{"summary":"changed it","rule_satisfied":"the rule checks X","needs_human":false}\n```';
  assert.deepEqual(parseReportedJson(text), { summary: "changed it", rule_satisfied: "the rule checks X", needs_human: false });
});

test("a report with an invalid escape still yields the fields the crew reads", () => {
  const text = '```json\n{"summary":"simplified the regex","rule_satisfied":"the rule checks \\\\d+ backtracking"}\n```';
  const parsed = parseReportedJson(text);
  assert.equal(parsed?.summary, "simplified the regex");
  assert.match(String(parsed?.rule_satisfied), /backtracking/);
});

test("prose is not a report", () => {
  assert.equal(parseReportedJson("I fixed it, it was easy."), null);
});
