/**
 * Prove the verifier asks the right question, against the real SonarQube API.
 *
 * The verify stage must ask "is there an analysis that contains my merge", not "is my merge the newest analysis".
 * This probe answers it for a merge that did close its issue (marked's S6861 merge) and for a sha that was never
 * merged, so a successor can see the function behave before trusting a night to it.
 *
 *   node scripts/probe-verify.ts 6a4c1c70dcd21cc256eb62ce2c7afd27b312f2c2 [projectKey]
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { analysisForRevision, type SonarConfig } from "../src/sonar.ts";

const revision = process.argv[2] ?? "6a4c1c70dcd21cc256eb62ce2c7afd27b312f2c2";
const project = process.argv[3] ?? process.env.SONAR_PROJECT ?? "vanshwadhwa24_marked";
const token = readFileSync(join(homedir(), ".nightjury", "sonar.token"), "utf8").trim();
const config: SonarConfig = {
  host: process.env.SONAR_HOST ?? "https://sonarcloud.io",
  token,
  projectKey: project,
};

const found = await analysisForRevision(config, revision);
const missing = await analysisForRevision(config, "0000000000000000000000000000000000000000");
console.log(`project ${project}`);
console.log(`analysis containing ${revision.slice(0, 8)}: ${found === null ? "none (a revert would be wrong)" : `yes, dated ${found.date}`}`);
console.log(`analysis containing a sha that was never merged: ${missing === null ? "none (correct)" : "yes - the match is broken"}`);
process.exit(found !== null && missing === null ? 0 : 1);
