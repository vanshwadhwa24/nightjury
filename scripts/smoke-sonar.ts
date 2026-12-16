/** Live check of the SonarQube reader against the real projects. Read-only, safe to re-run. */
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { countOpenIssues, gateStatus, listIssues } from "../src/sonar.ts";

const token = (await readFile(join(homedir(), ".nightjury", "sonar.token"), "utf8")).trim();
const host = "https://sonarcloud.io";

const target = { host, token, projectKey: "vanshwadhwa24_marked" };
const own = { host, token, projectKey: "vanshwadhwa24_nightjury" };

const issues = await listIssues(target, 5);
console.log(`marked: first ${issues.length} open issues`);
for (const issue of issues) {
  console.log(`  ${issue.rule} ${issue.severity} ${issue.component.split(":").at(-1)}:${issue.line ?? "?"} - ${issue.message.slice(0, 80)}`);
}
console.log(`marked open issues: ${await countOpenIssues(target)}`);
console.log(`marked gate: ${JSON.stringify(await gateStatus(target))}`);
console.log(`nightjury open issues: ${await countOpenIssues(own)}`);
console.log(`nightjury gate: ${JSON.stringify(await gateStatus(own))}`);
