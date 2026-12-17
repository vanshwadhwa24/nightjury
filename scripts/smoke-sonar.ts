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
console.log(`marked: first ${issues.length} open issues`);
for (const issue of issues) {
  console.log(`  ${clean(issue.rule)} ${clean(issue.severity)} ${clean(issue.component.split(":").at(-1) ?? "")}:${issue.line ?? "?"} - ${clean(issue.message)}`);
}
console.log(`marked open issues: ${await countOpenIssues(target)}`);
console.log(`marked gate: ${clean(JSON.stringify(await gateStatus(target)))}`);
console.log(`nightjury open issues: ${await countOpenIssues(own)}`);
console.log(`nightjury gate: ${clean(JSON.stringify(await gateStatus(own)))}`);
