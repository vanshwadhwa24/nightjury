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
