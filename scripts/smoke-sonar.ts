/** Live check of the SonarQube reader against the real projects. Read-only, safe to re-run. */
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { countOpenIssues, gateStatus, listIssues } from "../src/sonar.ts";

const token = (await readFile(join(homedir(), ".nightjury", "sonar.token"), "utf8")).trim();
const host = "https://sonarcloud.io";

const target = { host, token, projectKey: "vanshwadhwa24_marked" };
const own = { host, token, projectKey: "vanshwadhwa24_nightjury" };

/** Sonar text goes into a terminal: strip control characters and newlines so a message cannot forge a log line. */
const clean = (text: string): string => text.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 120);

const issues = await listIssues(target, 5);
// One JSON object per line. Nothing from Sonar is interpolated into prose, so a message cannot forge a line and
// there is no template to inject into.
const emit = (record: Record<string, unknown>): void => {
  process.stdout.write(`${JSON.stringify(record)}\n`);
};
for (const issue of issues) {
  emit({
    kind: "issue",
    rule: clean(issue.rule),
    severity: clean(issue.severity),
    file: clean(issue.component.split(":").at(-1) ?? ""),
    line: issue.line ?? null,
    message: clean(issue.message),
  });
}
emit({ kind: "summary", project: "marked", open: await countOpenIssues(target), gate: await gateStatus(target) });
emit({ kind: "summary", project: "nightjury", open: await countOpenIssues(own), gate: await gateStatus(own) });
