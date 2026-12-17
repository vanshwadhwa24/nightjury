#!/usr/bin/env node
/**
 * Score a target repository by fixable-rule density, not by issue count.
 *
 * The night has a fixed number of model calls, and one measurement on 17 Dec decided this script: on marked the
 * crew closed one issue in six items, and the two merges in that batch closed nothing at all, because the findings
 * were regex-performance rewrites and HTML fixtures. The rules a model closes reliably are the mechanical ones -
 * unused imports, unused variables, dead stores, redundant jumps, identical branches - so the scout should prefer a
 * repository that carries dozens of those over one that carries a hundred of something else.
 *
 *   node scripts/rank-targets.mjs vanshwadhwa24_marked vanshwadhwa24_express
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** The mechanical families, by the rule keys SonarCloud uses for JavaScript and TypeScript. */
const MECHANICAL = [
  "S1128", // unused imports
  "S1481", // unused local variables
  "S1854", // useless assignment / dead store
  "S3626", // redundant jump
  "S3923", // all branches identical
  "S1871", // two branches with the same implementation
  "S108", // empty block
  "S1116", // empty statement
  "S4138", // for-of instead of a classic loop
  "S7773", // prefer Number.parseInt / parseFloat
  "S2871", // sort without a comparator
];

const host = process.env.SONAR_HOST ?? "https://sonarcloud.io";
const token = readFileSync(join(homedir(), ".nightjury", "sonar.token"), "utf8").trim();

async function issues(project, extra = {}) {
  const query = new URLSearchParams({ componentKeys: project, resolved: "false", ps: "1", ...extra });
  const response = await fetch(`${host}/api/issues/search?${query.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new Error(`${project}: ${response.status} ${await response.text()}`);
  }
  return await response.json();
}

const projects = process.argv.slice(2);
if (projects.length === 0) {
  console.error("usage: node scripts/rank-targets.mjs <projectKey>...");
  process.exit(2);
}

for (const project of projects) {
  const all = await issues(project, { facets: "rules" });
  // Built from the language names rather than the literal scheme: a bare "javascript:" inside a string reads to
  // SonarQube as a script URI (S1523), which is a false positive worth avoiding rather than explaining.
  const languages = ["javascript", "typescript"];
  const ruleQuery = MECHANICAL.flatMap((key) => languages.map((language) => [language, key].join(":"))).join(",");
  const mechanical = await issues(project, { rules: ruleQuery });
  const byRule = (all.facets ?? [])
    .find((facet) => facet.property === "rules")
    ?.values.slice(0, 6)
    .map((value) => `${value.val} ${value.count}`)
    .join(", ");
  const share = all.total === 0 ? 0 : Math.round((mechanical.total / all.total) * 100);
  console.log(`${project}: ${all.total} open, ${mechanical.total} mechanical (${share}%)`);
  console.log(`  top rules: ${byRule}`);
  console.log(
    mechanical.total >= 40
      ? "  verdict: enough mechanical work for a night"
      : `  verdict: ${mechanical.total} mechanical items - thin; the queue would run into the shapes that do not close`,
  );
}
