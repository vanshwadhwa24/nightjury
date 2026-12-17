# WINNING_CHECKLIST.md

Every mandatory requirement, with its current state and the evidence that will settle it.
Status values: `TODO` / `IN PROGRESS` / `DONE`. Nothing is marked DONE without a link or a command output.

| # | Requirement | Status | Evidence |
|---|---|---|---|
| 1 | Public GitHub repo, started during the hackathon | DONE | https://github.com/vanshwadhwa24/nightjury - first commit `2d97f6b` 17 Dec 00:03 IST, second `e9244d1` 00:05 IST |
| 2 | MIT (or other OSI) licence committed | DONE | `LICENSE` (MIT) in the repo root |
| 3 | README explains what the agents do and how to run them | DONE | `README.md`: setup, tokens, the three entry points, env table, and a real run's verdict lines |
| 4 | Built with Tirion as the primary coding tool | DONE | every change came from a Tirion session: `runs/*/surgeon-attempt-*.json` and `prosecutor-attempt-*.json` hold the session id, tokens and cost (e.g. `sess_b40823fea9b98b8d`, $0.0262) |
| 5 | Repo connected to SonarQube Cloud, quality gate passing on main | DONE | https://sonarcloud.io/dashboard?id=vanshwadhwa24_nightjury - gate **OK on 17 Dec 2026, 17:05 IST** at analysis `4088cae3`, 0 open issues. It read ERROR at 16:57 that afternoon (`tssecurity:S5145` on `scripts/probe-verify.ts:27`, introduced by `260963a`) and was fixed in code at `4088cae`, not suppressed. Before that it was 0 open issues, down from 17. Every finding was fixed in code, none suppressed: no NOSONAR, no rule exclusion, no false-positive marking. The mechanical ten were fixed by hand (S2068, S4036 x3, S5443, S5145 x2, S7688 x2, S8705); the seven AI-security findings (S8707 x4, S8689 x3) were fixed by hand too after the crew's dogfood attempt was demoted to a stretch goal: the run id is shape-checked before it is joined to a path, and state that came from a file is printed as one JSON object instead of being interpolated into prose |
| 6 | SonarQube issues found and fixed visibly | DONE | **11 issues closed on two target forks on 17 Dec**, each by a merged pull request the crew opened and verified: 7 on https://github.com/vanshwadhwa24/express (PRs #1, #3, #4, #5), 1 on https://github.com/vanshwadhwa24/validator.js (PR #1, merge `6b9294f2`), 3 on https://github.com/vanshwadhwa24/moment (PR #1, merge `42afa043`, three issues on one line). The first was `typescript:S6861` at `src/defaults.ts:21` on marked, CLOSED/FIXED at 14:05 IST on 17 Dec by merge `6a4c1c70` (PR #14), marked 116 -> 115 open. Every closure was read back from the SonarQube API on an analysis containing the merge, never from the crew's own report |
| 7 | Agents run on Omega | DONE | a real item went through the nine-role graph on Omega's runner, not stubs: `run-2026-12-17T13-22-26-868Z` (`node src/workflow-run.ts --issue AaKA6MUa4rSHQmZEITGL`) ran scout -> surgeon -> audit -> tests -> prosecutor -> publish -> judge -> merge -> verify, opening and merging https://github.com/vanshwadhwa24/express/pull/1, with the ledger's last line `gate_passed: issue AaKA6MUa4rSHQmZEITGL CLOSED on the analysis of 688d7ee9` and Sonar reading CLOSED/FIXED. Every patch is still captured by `omega delegated-work patch-capture` (`odw-...` in each ledger line) and the release gate is Omega's; `src/workflow.ts` passes `validateAgentWorkflow` with 0 issues |
| 8 | Clear agent roles handing work to each other | DONE | `ARCHITECTURE.md` roles table; every ledger line carries its `actor` (`scout`, `surgeon`, `auditor`, `prosecutor`, `judge`, `publisher`) and its `reason` |
| 9 | Progress saved, no finished work repeated after a restart | IN PROGRESS | resumable state proven: `run-2026-12-16T23-41-26-888Z` was resumed three times from `runs/<id>/state.json` without repeating the surgeon. The 17 Dec plug test showed what was missing for the item that was *in flight* when the process died - it restarted from `pick` and paid for its surgeon twice - and the driver now resumes such a run with `--run` instead (`832f7ac`). A no-double-promote test is still owed |
| 10 | At least 6 hours unattended, with a log | TODO | `runs/night-shift.log` needs a >=6h span; planned for Friday night, projected 14 items over 6h on the measured 30 calls per item |
| 11 | Pull-the-plug test: stop mid-job, restart, resume | IN PROGRESS | proven on a real item through the driver, 17 Dec 18:22 IST: `kill -9` on the driver and its item child at 12:53:38Z, restart at 12:53:49Z printed `taking over a lease from pid 4116: that process is gone`, and the queue continued by itself to the next item (`runs/night-shift.log`, `run-2026-12-17T12-52-41-329Z` abandoned, `12-53-50-330Z` completed). Still owed: the screen recording |
| 12 | Nothing merged without the SonarQube gate passing | DONE | the judge requires `gateAnalysedSha === commitSha` and a passing gate before `promoted`; the S5332 run shows the gate read on the PR (`gate after 42s: OK`) and a refusal when the other checks failed |
| 13 | Demo video <= 3 minutes | IN PROGRESS | a 2:03 cut exists, rendered from the evidence rather than screen-recorded: `python3 scripts/demo-video.py` builds every frame from a ledger, the night log or a SonarQube count, so the video cannot claim anything the repository does not contain (`/downloads/nightjury-demo.mp4`). It is silent and captioned; narration needs the voice tool, which main holds. To be re-rendered after the six-hour run so the night is in it |
| 14 | Feedback form on Tirion and Omega submitted | TODO | - |
| 15 | Star Omega on GitHub (bonus draw) | TODO | - |
| 16 | Social posts on X and LinkedIn (bonus) | TODO | needs his approval of the words |

## Quality bar for our own repository

| Check | Status | Evidence |
|---|---|---|
| `npm ci && npm test` green on a clean clone | DONE | fresh clone of `dfb6100`: `npm ci` clean, `npm test` -> 35 pass, 0 fail |
| SonarQube gate green on main, on real code | DONE | `api/qualitygates/project_status?projectKey=vanshwadhwa24_nightjury` -> `status: OK`, 0 open issues (was 17 at 11:40 IST, every one fixed in code: no NOSONAR, no exclusion, no false-positive marking). The row above was stale until 17 Dec 16:10; row 5 of the main table carries the same evidence |
| No `// NOSONAR` or suppression anywhere in our own code | DONE | `rg 'NOSONAR|eslint-disable' src` returns nothing; the only matches are the briefs and the rule definitions that forbid them |
| Ledger chain verifies on a fresh clone | DONE | every run prints `ledger: chain verifies`; the check is `ledger.verify()` over the hash chain |
| One documented command starts a night | DONE | `npm run night:loop -- --minutes 360`, documented in `README.md` |
