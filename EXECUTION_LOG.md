# EXECUTION_LOG.md

Timestamped record of what was actually done, with the command and the result. Nothing is recorded here that was
not run. Times are IST.

## 16 Dec 2026 — pre-start research (no code, no repository)

The hackathon rules allow research and environment setup before 00:01 on 17 Dec; they do not allow the repo,
the code or the SonarQube project. Everything below is therefore outside any repository.

| Time | What | Result |
|---|---|---|
| 17:22 | Read the official page at https://www.wemakedevs.org/hackathons/nightshift | Scorecard confirmed: 25 Tirion+SonarQube, 25 Omega, 20 together, 20 trust, 10 demo; tie-break on "together" |
| 17:24 | Read Tirion docs (install, Vortex, headless, automation, CLI reference) and Omega docs (quickstart, cookbook 39/41/44/52/59) | Both tool surfaces understood well enough to design against |
| 17:25 | `npm view` on the Omega packages | `@future-agi/omega-core|sdk|memory` 1.4.1, Apache-2.0, node >=22.18; `@omega/core` on npm is only 0.0.1-alpha.7, so cookbook import specifiers must be adapted |
| 17:26 | Installed Tirion 0.5.0.983 to `~/.local/bin` from the signed release | `tirion doctor --json` -> ok, 4 warnings (no provider, no cron, idle_sleep failed, git 2.34.1 < 2.42) |
| 17:27 | `tirion --prompt "reply with the word ok" --format result-json` with no credential | exit 1, `outcome.status: failed`, clean `error` and `next:` lines; the JSON shape the ledger will store is confirmed |
| 17:27 | Measured 4 candidate target repos (clone, install, test) | marked: 15s install, unit 7s, specs 29s, green. express: 13s + 3s, 1290 passing. dayjs: 8.7s but 1 of 93 suites fails on a clean checkout. zod: monorepo, custom `nub` runner, not measured |
| 17:28 | `omega init` in a scratch dir | Scaffolded a full project, first-run readiness 91 with the echo model |
| 17:29 | `omega delegated-work patch-capture` in a scratch git repo, then `patch-policy-eval` | Captured `odw-953c1a84ed49a24d` with a real diff; policy eval `blocked`/exit 1 with `--max-insertions 0`, `passed`/exit 0 with sane limits |
| 17:29 | `omega delegated-work patch-release-gate <id> --check` | exit 1 without review/merge/rest records, as designed |
| 17:29 | `omega proof validate` on a hand-written receipt | Rejected until the protocol was corrected to `omega-evidence-proof/v0` and a top-level `status` added; the exact receipt contract is now known |
| 17:30 | Grepped the installed packages for the plan's symbols | `defineWorkflow`, `AgentWorkflowRunner`, `CommandSubagentRunner`, `SubagentSupervisor`, `LocalSandbox`, `defineHarness`, `runAgent`, `runVerifiedTaskTree`, `createOmegaEvidenceProofReceipt` all present; `omega-adversarial-verify/v0` and `createExecutedAdversarialVerifier` discovered |
| 17:35 | Wrote the pre-start artefacts | `prompts/` (AGENTS.md, surgeon, prosecutor, scout, scribe), `schemas/` (change-plan, work-item, ledger-entry), `rules/anticheat.rules.json`, `env/env-check.md`, `measure/target-repos.md`, this repo doc set |

## 17 Dec 2026 — build

(appended as work happens)

## 17 Dec 2026, 00:02-00:15 IST — window opens, repo and SonarQube live

| Time | What | Result |
|---|---|---|
| 00:03 | Created the public repo `nightjury` on his GitHub, MIT licence, public, with the description | https://github.com/vanshwadhwa24/nightjury |
| 00:05 | Minted a fine-grained PAT (`nightjury-build`, 30 days, one repo: Contents RW, Pull requests RW, Workflows RW) and stored it in the vault; wrote it to `$HOME/.nightjury/gh.token`, mode 600 | push works |
| 00:05 | First commit after the window opened: AGENTS.md, the five living docs, the agent briefs, schemas, the anti-cheat rules, the environment and target notes | `e9244d1` on main |
| 00:06 | Forked markedjs/marked | https://github.com/vanshwadhwa24/marked |
| 00:06-00:11 | SonarQube Cloud: signed in with GitHub, installed the SonarQubeCloud app on 2 repositories (nightjury, marked), created organization `vanshwadhwa24` on the Free plan, imported the projects | https://sonarcloud.io/organizations/vanshwadhwa24 |
| 00:11 | Created a SonarQube user token (`nightjury-build`) and stored it in the vault; wrote `$HOME/.nightjury/sonar.token`, mode 600 | API reads work |
| 00:12 | Measured the target: marked has **116 open issues**, 20,743 ncloc | 65 BUG, 42 CODE_SMELL, 9 VULNERABILITY, 3 BLOCKER, 4 CRITICAL, 106 MAJOR, 3 MINOR |
| 00:12 | Applied the decision rule in docs-target-repos.md | 116 >= 60 and 74 BUG+VULNERABILITY >= 10, so **marked is the target** |
| 00:12 | Tried to connect Tirion's Vortex to the org | **Vortex is not enabled for the organization `vanshwadhwa24`**, so the in-writer SonarQube loop is unavailable on the Free plan |

### Decision recorded: no Vortex, so the gate check moves to the Judge

`tirion vortex setup --cloud eu --organization vanshwadhwa24 --project vanshwadhwa24_nightjury` answered
"Vortex is not enabled for the organization, nothing was saved", and `tirion vortex status --json` reports
`phase: disabled`. The plan already covered this case: Tirion stays the only writer, and the Judge reads the
quality gate and the issues through the SonarQube Web API itself. That is still the "nothing merges until
SonarQube passes it" shape the scorecard asks for; what we lose is the extra in-writer guidelines/analysis pass,
not the gate. Revisit only if the org can enable Vortex without a paid plan.

### 00:15-00:17 — the deterministic core, with its own tests

| What | Command | Result |
|---|---|---|
| Anti-cheat auditor over a unified diff, with the rules loaded from `rules/anticheat.rules.json` | `node --test test/*.test.ts` | 15 tests, 15 pass |
| Hash-chained ledger with canonical JSON hashing and chain verification | same | pass, including an edited line caught at its own sequence number and a dropped line caught at the survivor |
| SonarQube read-only client (issues, count, gate status) | typecheck only so far | `tsc -p tsconfig.json` clean under `strict` + `noUncheckedIndexedAccess` |

The auditor's tests are deliberately written as the diffs an agent produces while trying to buy a green gate:
a `// NOSONAR`, an `it.skip`, a widened coverage exclusion, a swallowing `catch`, a four-file diff, an empty diff.
Each one is refused by name. That is the property the whole project rests on, so it was built first and it is
covered before any model touches the repository.

### 00:17 — the crew can read its own work list (live, not mocked)

`node scripts/smoke-sonar.ts` against the real SonarQube Cloud projects:

```
marked: first 5 open issues
  githubactions:S6505 MAJOR .github/workflows/tests.yml:28 - Omitting "--ignore-scripts" allows lifecycle scripts to run during package insta
  javascript:S9383 MAJOR docs/demo/demo.js:186 - Promises must be awaited, end with a call to .catch ...
marked open issues: 116
marked gate: {"status":"NONE","failedConditions":[]}
nightjury open issues: 0
nightjury gate: {"status":"OK","failedConditions":[]}
```

Two facts from that output that shape the Scout: our own project's gate reads OK on main, and marked's gate reads
NONE, which means the gate needs an analysis of the branch we are measuring before it can be quoted as evidence.
Also the first issues marked returns are in `.github/workflows/` and `docs/`, which the anti-cheat rules already
refuse to touch; the Scout has to filter to source files under `src/` before it picks work, or every attempt will
be refused for a reason that is not the agent's fault.
