# HANDOFF.md

Written 17 Dec 2026, 16:15 IST, by the build agent that expires at 17:22. Everything below was measured on the build
box; where a claim is an inference it says so. Read this file top to bottom before touching the code, then read
`EXECUTION_LOG.md` for the day's history and `NEXT_ACTIONS.md` for the queue.

Repo: https://github.com/vanshwadhwa24/nightjury (public, MIT). Branch `main`. The last code commit before this
file was `260963a`; this file arrived in the commit after it, so `git log --oneline -3` shows both.

## 0. If you read nothing else

1. `npm ci && npm test` and `npm run typecheck` - expect 39 passing and a clean typecheck.
2. `node scripts/probe-verify.ts` - expect a date for the S6861 merge and `none (correct)` for a bogus sha. If it
   fails, the verifier's revert logic is broken and a night could undo its own successes. Fix that first.
3. Read section 7. Two account-level items are blocked on a person's 2FA, and without them the express lane (the
   only lane with a good supply of fixable items) cannot be analysed.
4. Read section 6 before choosing what to queue. Do not queue S8786, S2310 or the HTML fixture rules.
5. Copy `runs/` somewhere durable - it is gitignored and it is the evidence behind every claim.

---

## 1. The product, and why it is shaped this way

NightJury is an autonomous night shift that only ships code it can prove. A crew of agents takes one SonarQube
issue at a time from a target repository, has Tirion (Sonar's coding agent) write the smallest fix, and promotes the
change only if it survives four independent checks: a deterministic anti-cheat audit, a reproduction that fails
before the change and passes after it, an adversarial prosecutor that tries to break it, and the SonarQube quality
gate bound to the analysed commit. Every verdict, refusals included, goes into a hash-chained ledger, and the
morning report is generated from the ledger rather than from the agents' own words.

The argument to a judge is one sentence: the hard part of an overnight agent is not doing the work, it is believing
it, so make the agent's own word worthless and make every claim survive something that did not make it.

Mandatory tools and where they sit: **Tirion** is the writer (surgeon and prosecutor are Tirion sessions, never
in-process model calls), **Omega** owns the durable parts (patch capture, patch policy, the release gate, proof
receipts) and the nine-role workflow graph, and **SonarQube Cloud** is the only authority allowed to merge.

## 2. State of every component

| Component | File | State |
|---|---|---|
| Stage runner: pick -> surgeon -> audit -> commit -> tests -> prosecutor -> publish -> judge -> merge -> verify | `src/cli.ts` (1,149 lines) | Working, end to end, proven by one closed issue. This is the production path. |
| Night driver: lease, time budget, queue, daily model budget, pacer, `runs/night-shift.log` | `src/night.ts` | Working. Spawns `src/cli.ts` per item. Its 6-hour span has not yet been run for real. |
| Omega workflow graph, nine roles | `src/workflow.ts` | Validates clean (`validateAgentWorkflow`, 0 issues). Exercised only with stub tools via `scripts/probe-workflow.mjs`. Not the production path. |
| Omega workflow runner (checkpoints, tool journal) | `src/workflow-run.ts` | Runs, used for one-item demos. Has not carried a real item through the graph. |
| SonarQube client | `src/sonar.ts` | Working: issues, rules, gate, PR analysis, issue status, analysis-by-revision. |
| Anti-cheat audit | `src/anticheat.ts` + `docs-rules-anticheat.json` | Working. Refuses NOSONAR, weakened/skipped tests, threshold and config edits, dependency changes, scope creep, and a change that does not touch a changed line at the defect. |
| Judge (four checks) | `src/judge.ts` | Working. Requires gate OK on the analysed commit sha. |
| Publish (push, PR, wait for gate) | `src/publish.ts` | Working, including `revertMerge`. |
| Release gate (Omega) | `src/release.ts` | Working: open -> review -> merge -> consolidation, read back before promoting. |
| Ledger, hash-chained | `src/ledger.ts` | Working; `ledger.verify()` runs at the end of every run. |
| Prompts and JSON contracts | `src/prompts.ts`, `docs-prompts/`, `docs-schemas/` | Working. The surgeon's brief carries the rule's own text and the code around the line. |
| Target ranking by fixable-rule density | `scripts/rank-targets.mjs` | Working. Numbers in section 6. |
| Close-rate harness | `scripts/measure-close-rate.sh` | Working, filters to `src/**` so HTML fixture noise cannot be counted as work. |
| Docs | `README.md`, `STRATEGY.md`, `ARCHITECTURE.md`, `EXECUTION_LOG.md`, `WINNING_CHECKLIST.md`, `NEXT_ACTIONS.md`, `docs-target-repos.md`, `docs-environment.md` | Current except where this file corrects them. |

## 3. Commands

Setup, from a clean clone (Node 22+, `git`, `tirion` and `omega` on PATH; no build step):

```bash
npm ci
mkdir -p ~/.nightjury && chmod 700 ~/.nightjury
# three mode-600 files, see section 4
```

One item, end to end (the debugging path):

```bash
TARGET_DIR=/tmp/nightjury-target SONAR_PROJECT=vanshwadhwa24_marked \
  node src/cli.ts --issue AaKAKUjp5YKgPPERkDNT --until=merge
```

Resume an interrupted item instead of re-running the surgeon:

```bash
node src/cli.ts --run run-2026-12-17T08-33-31-464Z --until=verify
```

One item through the Omega workflow (watch the graph, not the clock):

```bash
npm run night:workflow
```

A night (the six-hour run):

```bash
npm run night:loop -- --minutes 360 --max-items 30 --pace 30
```

Two lanes in one night: set `NIGHTJURY_SECOND_PROJECT`, `NIGHTJURY_SECOND_DIR`, `NIGHTJURY_SECOND_URL` to the second
target; the queue then spans both.

Checks:

```bash
npm test                                   # 39 tests, all pass at 260963a
npm run typecheck                          # tsc, clean
node scripts/probe-workflow.mjs            # the promotion path on Omega's runner with stubs
node scripts/probe-verify.ts               # proves analysis-by-revision against the live API
node scripts/rank-targets.mjs              # mechanical density per candidate repo
```

Environment the runner reads: `TARGET_DIR`, `TARGET_URL`, `TARGET_BASE` (branch PRs target; **moment needs
`develop`**), `SONAR_PROJECT`, `SONAR_ORGANIZATION`, `TIRION_MODEL`, `PROSECUTOR_MODEL`, `SURGEON_TIMEOUT_SECONDS`,
`PROSECUTOR_TIMEOUT_SECONDS`, `MAX_ATTEMPTS`, `MODEL_DAILY_CAP`, `GATE_DEADLINE_MS`, `NIGHTJURY_NO_AUTOMERGE`,
`NIGHTJURY_SECOND_*`, `NIGHT_STUB_SECONDS`.

`PATH` needs `$HOME/.local/bin:$HOME/.npm-global/bin`, and Tirion needs `TIRION_BUILD_PROVIDER_PROFILE=google`.

## 4. Credentials

Three files, mode 600, in `~/.nightjury/`. Never print them, never put them in a message.

| File | What it is | How to get one |
|---|---|---|
| `gemini.key` | Google AI Studio key used by Tirion's google provider profile | AI Studio -> API key. The user's key is in place; a fresh one is free. |
| `gh.token` | Fine-grained PAT, repo-scoped to nightjury + marked + express, contents and pull-requests write | GitHub -> Settings -> Developer settings -> Fine-grained tokens. **It cannot fork** (`Resource not accessible by personal access token`); forks are made through the web UI instead. |
| `sonar.token` | SonarCloud user token, used for every API read and for the gate | SonarCloud -> My Account -> Security. |

SonarCloud API note that cost an hour: `/api/rules/show` needs `organization=vanshwadhwa24` or it answers 400, and
`/api/project_analyses/search?revision=<sha>` **ignores the revision parameter** on this instance (a bogus sha
returns the whole list), so any revision match must be done client-side over the returned analyses.

Model quota, measured on this key: `gemini-3.5-flash-lite` works and is the one to reserve for real work;
`gemini-3-flash-preview` allows 20 requests/day; `gemini-3.5-flash` exhausted and resets around 13:32 IST;
`gemini-2.5-*` is not available to this key; `gemini-3.1-flash-lite` has quota but is too weak to do the surgery.
A 429 is a capacity event with a reset time, never "the model failed".

## 5. What is proven, and how to re-prove each one

1. **One issue genuinely closed.** `typescript:S6861` at `src/defaults.ts:21` on marked is CLOSED/FIXED, closed by
   the analysis of merge `6a4c1c70` (PR https://github.com/vanshwadhwa24/marked/pull/14). Re-prove:
   `curl -u "$(cat ~/.nightjury/sonar.token):" 'https://sonarcloud.io/api/issues/search?issues=AaKAKUji5YKgPPERkDNS'`
   -> `"status":"CLOSED","resolution":"FIXED"`. Open count on marked went 116 -> 115.
2. **Our own gate is green.** `api/qualitygates/project_status?projectKey=vanshwadhwa24_nightjury` -> `OK`, 0 open
   issues (was 17). Nothing was suppressed: no NOSONAR, no rule exclusion, no false-positive marking.
3. **The verifier now asks the right question.** `node scripts/probe-verify.ts` must print a date for
   `6a4c1c70dcd21cc256eb62ce2c7afd27b312f2c2` and `none (correct)` for a sha that was never merged. Run it before
   any night.
4. **Crash recovery on the driver.** `kill -9` mid-item then restart gives
   `taking over a lease from pid 1231: that process is gone`; SIGTERM gives `SIGTERM received; releasing the lease
   and stopping` and an empty lock. Stub-only, no model calls; the real-item version with a screen recording is
   still owed (checklist row 11).
5. **The workflow's promotion path.** `node scripts/probe-workflow.mjs` runs the real graph on Omega's runner with
   stub tools and fails if `publish`, `merge` or `verify` never execute. Stub evidence is quarantined in
   `runs/rehearsal.log`; it is never mixed with real runs.
6. **Resumability.** `run-2026-12-16T23-41-26-888Z` was resumed three times from `runs/<id>/state.json` without
   repeating the surgeon.
7. **A merge that closes nothing does not survive.** The verify stage reverts it, by PR, and the ledger records a
   `reverted` event. Two 17 Dec merges were reverted this way by hand (PR #17, merge `8de637c2`); the pipeline does
   it itself from `260963a` on.

## 6. The Friday plan, with the numbers measured today

Close rate, measured one item at a time on 3.5-flash-lite: **1 closed out of 6 attempted**. The batch of five was
0/5 (S2310 x2 parked, S8786 x3 merged-or-parked without closing); the one success was the mechanical S6861.

Mechanical-rule density, `scripts/rank-targets.mjs` (unused imports and variables, dead stores, redundant jumps,
identical branches, empty blocks, S7773, S2871):

| Repo | Open issues | Mechanical | Note |
|---|---|---|---|
| marked | 112 at measurement (115 now) | **0** | 44 are `Web:InputWithoutLabelCheck` inside HTML fixtures, which the anti-cheat refuses to "fix" by weakening a test; 22+5 are S8786 regex work, which does not close |
| express | 75 | **19** (S7773 x12, S2871 x7) | fast suite (1,290 tests, 3 s) but **SonarQube has never analysed a pull request here** |
| nightjury | 0 | 0 | all fixed |
| careergraph | 8 | 0 | Python, out of scope |

So no repo in hand reaches the forty items the plan wanted. Three more were forked through the UI on 17 Dec -
`vanshwadhwa24/moment` (default branch **develop**), `vanshwadhwa24/validator.js`, `vanshwadhwa24/async` - and none
of them has a SonarQube project yet, because creating one needs the same app access that is blocked (section 7).

The night to run, in order of preference:

1. **Express, if the app access is fixed**: 19 mechanical items in a lane with a three-second suite. Measure the
   close rate on five before committing the night to it; if it holds near the S6861 shape, a 16-item night lands
   five or more closures.
2. **Marked's mechanical remainder**: whatever `rank-targets.mjs` finds after a re-run, plus the dogfood lane
   (`NIGHTJURY_SECOND_PROJECT=vanshwadhwa24_nightjury`) if our own gate ever goes red again.
3. **Never** queue S8786, S2310, or the HTML fixture rules. They are the shapes that produced 0/5 and a merge that
   closed nothing. That reasoning belongs in the scout brief and in the docs a judge reads.

Projected items: at the measured 30 model calls per item and roughly 1,000 calls a day on the lite models, a
six-hour night is 14-16 items. With the 1-in-6 rate that is two or three closures; with the mechanical shape it
should be better, which is exactly why the express lane matters.

## 7. The two account-level things still pending

1. **SonarCloud GitHub app repository access.** Adding a repository to the app's access lives at
   https://github.com/settings/installations/193780878, behind GitHub **sudo mode**, which re-asks for 2FA. The
   vault has no authenticator setup key for the account (`totp_setup_missing`), and the "email me a code" option
   delivered nothing to the connected inbox. A person has to approve on their phone or hand over one code. Until
   then: express is never analysed as a pull request (proved: a real PR on the express fork produced no analysis in
   84 s, while marked lists 17 analysed PRs), and moment, validator.js and async cannot be imported at all.
2. **A token that covers the new repos.** The current fine-grained PAT covers nightjury, marked and express only. It
   can push branches to those three, and it cannot fork. Minting a new one is also a sudo-protected page, so it
   rides on the same approval. Needed scopes: contents write, pull requests write, on the four chosen repos.

## 8. Open defects, by severity

- **P1 - verify used to revert on a timeout (FIXED at `260963a`, re-verify first).** It compared the *latest*
  analysis against the merge sha and reverted after six minutes. Any later commit moved "latest" away from a good
  merge; a slow queue would undo a correct fix in public. Now: an analysis containing the merge is required before
  anything is reverted, a timeout parks with a reason and reverts nothing. **The successor must re-run
  `node scripts/probe-verify.ts` and then watch one real item's verify stage before trusting a night to it.** A
  revert storm would undo the whole night.
- **P2 - `night.ts` spawns `cli.ts` per item rather than running the Omega workflow graph.** The graph is real and
  validates, but the durable path in production is the stage runner. Checklist row 7 stays IN PROGRESS until one
  real item goes through `npm run night:workflow`. This is the 25-point item.
- **P2 - no double-promote test.** The ledger and state make double promotion unlikely; no test proves it.
- **P2 - the plug test on a real item, with a screen recording, is owed** (row 11). Driver-side proof exists only
  with stubs.
- **P3 - `runs/` and `state/` are gitignored.** The ledgers behind every claim live only on the build box. If the
  box is rebuilt, the evidence is gone; copy `runs/` somewhere durable before Friday.
- **P3 - `docs-target-repos.md` predates the density measurement** and still calls marked the primary target on
  issue count. Section 6 supersedes it; the file itself says so nowhere yet.
- **P3 - README's status paragraph and the checklist's "quality bar" table were stale** (gate FAILING, 35 tests).
  The checklist row is corrected; the README status line is not.

## 9. What I would not want lost

1. A refutation is only a refutation if the prosecutor's test passes on the parent and fails on the child.
   `no_refutation` is acceptable for CODE_SMELL only, never for BUG or VULNERABILITY.
2. Only an added or removed line *at the defect* counts as touching it. A hunk that merely contains the line is not
   a fix, and this is what turned one closure into zero on an earlier merge.
3. The surgeon's brief must carry the rule's own text (`/api/rules/show`, with `organization`) and the code around
   the line. A brief with only a line number produces plausible edits that close nothing.
4. Close rate tracks fixable-rule shape, not issue count.
5. A guard that cannot fire is worse than none. SonarQube's PR analysis reports only the issues a PR *introduces*,
   which is why the pre-merge guard was removed rather than kept looking reassuring.
6. A merge that does not close its issue must be reverted; the fork is evidence a judge reads.
7. A 429 is capacity with a reset time, never a model failure.
8. Omega patch capture reads `git diff HEAD`: unstage before capture, restage after, or the capture is empty and the
   policy refuses it as high risk.
9. `omega delegated-work patch-release-gate --check` opens a fresh `captured` gate every run; the authority is the
   persisted record, so pick the furthest-advanced stage and record the review before reading the gate back.
10. Never fabricate a log, a test result or a run. A staged demo or a faked log is an explicit disqualification in
    this hackathon, and the ledger's value to a judge is that it has never contained one.

## 10. Still owed before submission (23 Dec 23:59 IST)

Six hours unattended with `runs/night-shift.log` spanning >= 6 h (row 10); the plug test on a real item (row 11);
one real item through the Omega workflow (row 7); the demo video under three minutes (`docs/DEMO.md`); the feedback
form on Tirion and Omega; the X and LinkedIn posts, which need the user's approval of the words. Submission itself
is closed until the organisers open it: `submission_mode` on https://wemakedevs-server.onrender.com/hackathons/nightshift
was still `none` at 16:07 on 17 Dec.
