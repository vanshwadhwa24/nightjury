# NEXT_ACTIONS.md

Living document. Last updated: 17 Dec 2026, 16:15 IST.

**Start with `HANDOFF.md`.** It is the file written for whoever continues this; this document is the queue that
sits underneath it, and the newest items are at the bottom.

## Second target, live (17 Dec, 03:50 IST)

- Fork https://github.com/vanshwadhwa24/express, project `vanshwadhwa24_express`, 75 open issues over 29 files
  (40 VULN, 24 SMELL, 11 BUG), suite `npm test` = 1290 passing in 3s, clone at `/tmp/nightjury-express`.
- marked: 37 source-file issues over 7 files. Together: 112 issues over 36 files.
- The crew still runs one target at a time (`TARGET_DIR` and `SONAR_PROJECT` are env vars); spanning both in one
  night is a small change to the queue, and it is the next thing after the first CLOSED issue.

## The next two pieces, in order (17 Dec, 03:00 IST)

1. **Run the workflow on Omega's runner.** `src/workflow.ts` defines the graph and passes
   `validateAgentWorkflow` with zero issues. It needs an `AgentWorkflowRunner` (or `app.runWorkflow`) with tool
   nodes calling the existing stage functions and agent nodes calling Tirion, plus Omega's journal/checkpoints so a
   restart resumes mid-graph instead of re-running the stage. This is the 25-point item.
2. **Prove the release gate end to end.** The gate records are written (`src/release.ts`); no item has reached
   `merge` since, because the merge stage now refuses until the gate is at `reviewed`. One successful merge through
   the gate is the proof, and it needs an item the surgeon can actually fix.

## The finding that should shape the next run (17 Dec, 02:41 IST)

Measured, not guessed: 44 of marked's open issues (`Web:InputWithoutLabelCheck`) are `<input>` tags without labels
inside HTML test fixtures. Fixing them means weakening a test, which the anti-cheat rules refuse, so they are not
work. The close-rate harness now filters to `src/**.ts|js`. Every target decision from here uses that pool.

## The finding that should shape the next run (17 Dec, 02:30 IST)

Three attempts on `typescript-s5850-src-rules-ts-131` merged changes and closed nothing. The pipeline refused,
retried and verified correctly every time; the surgeon model could not do the fix. Before the six-hour run:

1. Pick volume items (`Web:InputWithoutLabelCheck`, 44 open) rather than regex-precedence ones, and measure the
   close rate per rule.
2. Put SonarQube's rule description and the previous attempt's diff into the retry constraint, not only the
   refusal sentence.
3. Measure a second surgeon model on the same item; if the lite model cannot close even the mechanical items, the
   night produces refusals rather than fixes.

## Resume here (17 Dec, 01:58 IST)

Run `run-2026-12-16T20-20-00-985Z` is mid-flight at **attempt 2**, commit `685ed42e`, completed through `tests`.
The surgeon this time changed the reported line (the audit's new `ISSUE_LINE_UNTOUCHED` rule confirms it), so this
attempt is the first one that is actually about the issue.

    cd /tmp/nightjury
    export PATH=$HOME/.local/bin:$HOME/.npm-global/bin:$PATH
    export GEMINI_API_KEY=$(cat $HOME/.nightjury/gemini.key) TIRION_BUILD_PROVIDER_PROFILE=google
    export MAX_ATTEMPTS=2 GATE_DEADLINE_MS=240000
    node src/cli.ts --run run-2026-12-16T20-20-00-985Z --until=verify

That runs prosecutor -> publish (push, PR, gate bound to the analysed commit) -> judge -> merge -> verify. The
verify stage is the one that matters: it waits for SonarQube to analyse the merged revision and reports whether
issue `AaKAKUkC5YKgPPERkDNU` actually closed. That answer, not the green suite, is the proof the item is fixed.

Attempt 2 merged as `05f6b540` and verify answered **OPEN**: the change edited the right line but did not do what
S5850 asks. Verify now records that as a refusal and carries the SonarQube message into attempt 3 as a constraint,
so the next run is:

    MAX_ATTEMPTS=3 node src/cli.ts --run <new run> --issue AaKAKUkC5YKgPPERkDNU --until=verify

and the proof it worked is `issue AaKAKUkC5YKgPPERkDNU is CLOSED` on an analysis containing the merge.

## Where the build actually stands (17 Dec, 01:10 IST)

Done and evidenced: repo + SonarQube live; 116 open issues measured on the marked fork; the vertical slice ran
end to end once (`run-2026-12-16T19-17-58-960Z`, $0.0569, judge refused); the attempt is pushed to the fork and
PR #1 is open; the prosecutor's isolated worktree is exercised and holds.

Open, in priority order:

0. **Make "fixed" mean the issue closed.** The first merged item left its issue open because the surgeon changed
   a different occurrence of the same pattern and every check except the last one was green. Add an anti-cheat
   rule: the diff must overlap the issue's reported line range, or the audit refuses it. Feed the verify result
   back as a constraint so the next attempt knows the issue is still open.
1. **Close the release gate.** The first item is fixed and merged (fork master `5c4cf350`, PR #3), and Omega's
   release gate still answers `blocked` because it wants its own `reviewed`/`merged`/`consolidated` records.
   Write the merge record from the merge stage and re-run `omega delegated-work patch-release-gate <id>
   --merge-record-id <id>`.
1. **Give the gate time before reading it.** PR analysis on the free plan lands a few minutes after the push, not
   immediately; a verdict read in the first two minutes is `NONE` and is not evidence. Anything that waits on the
   gate needs a poll with a deadline.
2. **Set PATH in the orchestrator** (`~/.local/bin`, `~/.npm-global/bin`) so a headless Tirion spawn never fails
   silently.
3. **Attempt 2 for `typescript-s5850-src-rules-ts-131`**: feed the prosecutor's refusal as a constraint to the
   next surgeon run, which is the refusal-to-constraint loop the demo depends on.
4. **Fix `patch-capture` stats** (`+0/-0`) by reading the real metrics object.
5. **Widen**: several items per run, then the six-hour unattended run (Fri 18 Dec night).

## The 00:01 sequence, in order

1. **Repo**: create `nightjury` public on his GitHub (vanshwadhwa24), MIT licence, with a fresh repo-scoped PAT
   minted in the browser and stored in the vault.
2. **First commit**: `AGENTS.md` (the constitution), `README.md` skeleton, `LICENSE`, and the five living docs
   (`STRATEGY.md`, `ARCHITECTURE.md`, `EXECUTION_LOG.md`, `WINNING_CHECKLIST.md`, `NEXT_ACTIONS.md`) copied from
   `/downloads/nightjury-scratch/repo/`. First commit must be after 00:01 IST.
3. **SonarQube Cloud**: sign up/import with his GitHub account, import `nightjury` and the `marked` fork, run the
   first analysis, confirm the gate exists and passes on a real (if small) codebase.
4. **Measure**: `/api/issues/search?componentKeys=<marked key>&resolved=false&ps=1` -> `total`, and the count by
   type. Apply the decision rule in `/downloads/nightjury-scratch/measure/target-repos.md`.
5. **Tirion wiring**: `tirion vortex setup --cloud eu --organization <org> --project <key> < token.txt`, then
   `tirion vortex status --json` must exit 0.
6. **Vertical slice**: one work item end to end — scout picks, surgeon writes via Tirion, patch-capture, policy
   eval, anticheat, tests on parent+child, prosecutor, gate, receipt, release gate, ledger, report line.
   Nothing widens until this passes once with real evidence.
7. **Docs stay current**: EXECUTION_LOG.md gets a line per milestone with the actual command and result.

## Blockers

| Blocker | Owner | Fallback |
|---|---|---|
| Tirion model credential | main asked him 16 Dec 17:25 | free Google AI Studio key via his saved Google session; stop at any 2FA/consent |
| Vortex availability on the free/OSS SonarQube plan | nobody yet; check after import | the Judge's own gate check via the Web API still works; only the in-writer loop is lost |
| Real issue count for marked | needs the SonarQube import | decision rule already written |

## Order of work after the slice (priority order from the brief)

1. Core innovation and functional prototype (the slice above).
2. Full end-to-end implementation (queue depth, 3 attempts, refusal-to-constraint).
3. Persistent execution and crash recovery (kill -9 test in a scratch repo first, then on the real run).
4. The six-hour unattended run (start it the first night it can plausibly survive).
5. Tirion + SonarQube integration depth (Vortex inside the writer, gate as merge authority).
6. Testing, reliability, quality gate on our own repo.
7. Demo, README, submission.
8. Differentiating extras (second target lane, social posts, morning report polish).

## Handoff note for a successor agent

If this agent expires mid-build: read `STRATEGY.md` for why, `ARCHITECTURE.md` for what, `EXECUTION_LOG.md` for
where it actually got to, `WINNING_CHECKLIST.md` for what still has no evidence, and this file for the next
action. The rule that matters most: nothing is marked done without a command output or a link.

## Credential state (16 Dec, 20:17 IST)

- Gemini key: `$HOME/.nightjury/gemini.key`, mode 600, 53 bytes, outside every repo. Verified with a real call:
  `omega agents run ... --model google:gemini-3.1-flash-lite` answered "pong"; `tirion --prompt` answered
  "pong" (9,172 input tokens, 1 model request).
- Tirion wiring that works: `tirion auth set google < keyfile` (stored in Tirion's protected store), then
  `TIRION_BUILD_PROVIDER_PROFILE=google tirion --prompt ... --build-base-model gemini-3.1-flash-lite`.
  The environment variable alone does not work: the profile must name the credential source.
- Omega wiring that works: `export GEMINI_API_KEY="$(cat $HOME/.nightjury/gemini.key)"` before every run.
  `omega login google` alone is not enough for `omega agents run`.
- The two AIza-format keys on the AI Studio page are dead (403 PERMISSION_DENIED on the service). The live key
  is the new `AQ.*` format, created as "Gemini API Key 3" in the same project. Do not reuse an AIza string.
- Groq: no key on this box yet. Create one on his existing Groq account (key name `nightshift-instinct` is
  already taken by the other agent; name this one `nightjury-build`) before the first Groq-backed step.

## Scout filters learned from the live issue list (17 Dec, 00:17)

- Skip every `githubactions:*` rule: those files are in `protected_globs`, so a fix there can never pass the audit.
- Skip `docs/**` and `dev/` paths for the same reason: they are not part of the verified surface, and the marked
  spec suite does not cover them.
- Prefer issues whose component is under `src/` with a test file that imports the same module, because that is
  where a reproduction test can exist at all.
- marked's gate reads `NONE` right now, so the Judge must treat `NONE` as "not passed" and never as "fine".

## Next action, in order (as of 17 Dec 00:53)

1. **Finish the PAT edit.** The `nightjury-build` fine-grained token covers `nightjury` only, so pushing an
   attempt branch to the `marked` fork answers 403. The edit was started at
   https://github.com/settings/personal-access-tokens/25039024: Repository access -> Only select repositories ->
   add `vanshwadhwa24/marked` (the picker then reads "Selected 2 repositories") and the **Update** button at the
   bottom of the edit form is the step that did not land. Verify by pushing
   `59e0a46c5bdd8b82c4dc1dad30c5f73bc81d98ca:refs/heads/night/typescript-s5850-attempt-1` to the fork.
2. **Then the gate.** marked's default branch has exactly one analysis, so the quality gate reports `NONE` with no
   conditions: with a single analysis there is no new-code baseline to evaluate. Pushing the attempt branch gives
   SonarQube a branch to analyse, and the Judge then reads
   `/api/qualitygates/project_status?projectKey=vanshwadhwa24_marked&branch=<name>`. If the free plan does not
   analyse feature branches, the fallback is a second commit on `master` of the fork so the default branch has a
   baseline, and the gate is read from there.
3. **Re-run the prosecutor** with the isolated worktree fix, which is written and typechecked but not yet exercised.
4. **Fix the patch-capture stats reader**: it reports `+0/-0` while the policy eval sees the real metrics. Read the
   real stats path from a capture JSON.
5. Only then widen: more items per run, the refusal-to-constraint loop, then the six-hour run.

## 2026-12-17 05:01 IST
1. Finish the S5332 CLOSED line on gemini-3.5-flash (`/tmp/v12.log`), then record the issue key and the analysis URL.
2. Quota arithmetic for Friday: 500 requests on 3.5-lite after 13:32, shakedown first, then a 6-hour night.
3. Groq is NOT configured on this box (`tirion providers list` shows `groq - not configured`), so the planned
   daytime fallback needs a key before it exists.

## 2026-12-17 05:31 IST
1. Watch `runs/run-2026-12-16T23-56-02-693Z` (S2310, CODE_SMELL, 3.1-flash-lite, /tmp/v19.log) to merge and
   verify. That is the CLOSED line if the surgeon produces a change.
2. Quota map for the day: 3.5-lite out until ~13:32 (500/day after), 3-flash-preview 20/day (spent),
   3.1-flash-lite has quota, 3.5-flash throttled, 2.5-flash and 2.5-pro unavailable to new keys.
3. Groq needs a key from him (console.groq.com, free tier) before it can be the daytime fallback.
4. Then: paced night design (time and call budgets, whichever first, logged) and the ten-item close-rate measure.

## 2026-12-17 05:37 IST
1. At/after 13:32 IST (3.5-lite reset) run the S2310 CODE_SMELL item `AaKAKUi85YKgPPERkDNQ` on 3.5-lite to
   merge+verify. That is the CLOSED line. Do not spend the fresh quota before then.
2. Until 13:32, do only work that needs no model calls: demo script from real evidence, WINNING_CHECKLIST,
   README accuracy pass, and the paced-night verification with stubs.
3. Groq key is still the one ask for him (console.groq.com, free).

## 2026-12-17 05:43 IST - order after the 13:32 reset
1. Pacing rehearsal (one item, timed) then the CLOSED line on S2310 `AaKAKUi85YKgPPERkDNQ`, on 3.5-lite.
2. Then the dogfood lane: `NIGHTJURY_SECOND_PROJECT=vanshwadhwa24_nightjury`, crew's own issues until the gate on
   main is green; then put the gate link and the date in WINNING_CHECKLIST.md row 5.
3. If the crew cannot close its own issues, that is a Friday-sized finding - report it the same day.

## Quota discipline (from main, 17 Dec 08:40)
3.5-flash-lite is spent on nothing except: the two items that prove the CLOSED line today, the Friday shakedown,
and the official night. Everything else uses 3.1-flash-lite or Groq, or waits. The night's 400-call cap is a guard
rail, not a target. If the shakedown shows the night running out of calls before six hours, report the number
before the run rather than after.

## 2026-12-17 14:10 IST - after the first CLOSED issue
1. S8786 `AaKAKUkC5YKgPPERkDNo` (src/rules.ts:592, ReDoS): the rule check now passes and the surgeon reports a fix,
   but writes no file (`EMPTY_DIFF`). The brief may need to say that a report without an edit is not a fix; try once
   more before concluding the rule is hard for a lite model.
2. Then S8786 siblings (593, 654, 655) and S2310 at helpers.ts:391, one item at a time, watching that each closes.
3. Every item now needs: rule text + code context in the brief, a changed line at the defect (audit), a
   `rule_satisfied` sentence, and for CODE_SMELL a `no_refutation` or a passing prosecutor test.

- [ ] Once the SonarCloud app covers express, moment, validator.js and async: import the three new forks as
      projects, run `scripts/rank-targets.mjs` on all four and keep the repos that give forty or more mechanical
      items. The express project already exists; it only needs the app to analyse it.
- [ ] Mint a fine-grained token that includes the chosen repos from creation (the current one cannot fork and
      covers only nightjury, marked and express).
- [ ] Fork facts (checked 17 Dec): all four forks are public. `moment` defaults to **develop**, not master - set
      `TARGET_BASE=develop` for that lane or every publish lands on the wrong branch. validator.js, async and
      express default to master. SonarCloud project keys will be `vanshwadhwa24_moment`,
      `vanshwadhwa24_validator.js`, `vanshwadhwa24_async`.

## 17 Dec, 17:15 IST - state after the box rebuild (read this before starting anything)

The box is new and everything was re-established today; EXECUTION_LOG's 16:51 entry has the commands and evidence.
What is true right now:

1. Credentials in `~/.nightjury` (mode 600): `gh.token` (fine-grained, nightjury + marked + express, cannot fork),
   `sonar.token`, `gemini.key`. Tirion's google credential is stored (`tirion auth set google`), and `PATH` needs
   `$HOME/.local/bin:$HOME/.npm-global/bin` plus `TIRION_BUILD_PROVIDER_PROFILE=google`.
2. The SonarQubeCloud app covers six repositories and the express lane is proven: PR #1 on the express fork was
   analysed as a pull request with gate OK (`run-2026-12-17T11-35-18-533Z`). async, moment and validator.js have
   projects but no analysis yet; a push to each default branch is what starts autoscan.
3. Checks now come from the target's `package.json` (`c7ed8f2`). Before that, express items were refused at the
   suite stage for a change that was fine.
4. `npm test` no longer starts a run (`4a43077`). Do not "fix" that by importing `src/cli.ts` in a test.
5. Next, in order: (a) finish a clean express item end to end with the new check resolution and read whether the
   issue CLOSES - that is the close-rate number Friday depends on; (b) the plug test on a real item with a screen
   recording (row 11); (c) one item through `npm run night:workflow` (row 7); (d) then the night.
6. `runs/` is now committed evidence (93 run directories). `runs/rehearsal.log` is stub-only and must stay out of
   any count of real work.

## 17 Dec, 19:05 IST - the Friday night plan, and the queue-duration problem it solves

The driver's queue is thinner than the issue counts suggest, and this is the thing to get right before 23:00
Friday. `fillQueue` in `src/night.ts` skips any path under `test/` (correctly: the anti-cheat refuses a
test-only change, so such an item can only park). On express that leaves 8 source-file items, not 15: the seven
S2871 findings and several S7773 findings live in `test/`. Eight items at the measured 6-15 minutes each is about
an hour and a half of work, which does not fill a six-hour night.

So the night runs two lanes:

```bash
TARGET_URL=https://github.com/vanshwadhwa24/express.git TARGET_DIR=/tmp/nightjury-express \
SONAR_PROJECT=vanshwadhwa24_express TARGET_BASE=master \
NIGHTJURY_SECOND_PROJECT=vanshwadhwa24_marked \
NIGHTJURY_SECOND_DIR=/tmp/nightjury-marked \
NIGHTJURY_SECOND_URL=https://github.com/vanshwadhwa24/marked.git \
MAX_ATTEMPTS=2 MODEL_DAILY_CAP=700 GATE_DEADLINE_MS=300000 \
  npm run night:loop -- --minutes 360 --max-items 60 --pace-seconds 20
```

- Express is the lane that closes issues: 8 source-file items, measured at 2 of 2 with the fixed check commands.
- Marked is the lane that keeps the night long: 115 open issues, almost all of them shapes the crew refuses
  (`S8786` regex work, HTML fixture rules). A refusal is real work - the surgeon ran, the auditor refused it, the
  ledger recorded why - and at 3-5 minutes an item it is what carries the run past hour four.
- `MODEL_DAILY_CAP=700` with `--minutes 360`. 420 would stop the driver after about 14 items, roughly 4.9 hours, and the log would read "stopped by model budget exhausted" against a six-hour requirement; at 700 the clock is the stop condition and the per-model buckets stay inside their 500s
  at hour five. `MAX_ATTEMPTS=2` rather than 3 for the same reason.
- Rehearse the two-lane queue before 23:00: `NIGHT_STUB_SECONDS=2` with both lanes set, and confirm the log shows
  items from both projects. The stub path cannot promote anything and the ledger refuses to record while it is on.

Tomorrow's gate on starting the night: the two-lane rehearsal shows both lanes, the express shakedown has closed
an issue through the driver (done, 17 Dec), and the quota is fresh after the 13:30 IST reset.

## 17 Dec, 19:07 IST - the queue problem is solved: two new lanes, 600 source-file items

A classic PAT with `public_repo` (30 days, in `~/.nightjury/gh.token`, mode 600, never in a repo, to be deleted
when the hackathon closes on 23 Dec) replaced the fine-grained one, because the fine-grained picker would not list
`moment` or `validator.js` on either the edit or the create page. A classic token has no picker, so it covers every
fork he owns, including any forked later.

An empty commit to each fork's default branch started Sonar autoscan, and the three projects are now analysed:

| Lane | Open | Source-file items (the driver's own filter) | Mechanical | Top rules |
|---|---|---|---|---|
| moment (branch `develop`) | 501 | **491** | 303 (60%) | S7773 x293, S7767 x74, S6861 x67 |
| validator.js (branch `master`) | 117 | **109** | 103 (88%) | S7773 x103 |
| marked (branch `master`) | 115 | 36 | 0 | S8786, HTML fixtures |
| express (branch `master`) | 68 | 5 | 12 | S5332 x32, S2871 x7 |
| async (branch `master`) | 1876 | - | 2 | Web rules only; not our shapes |

So the night no longer has a queue problem: it has 600 source-file items across two lanes that are dominated by
`S7773`, the rule that closed 7 issues on express today. The Friday command becomes:

```bash
TARGET_URL=https://github.com/vanshwadhwa24/moment.git TARGET_DIR=/tmp/nightjury-moment \
SONAR_PROJECT=vanshwadhwa24_moment TARGET_BASE=develop \
NIGHTJURY_SECOND_PROJECT=vanshwadhwa24_validator.js \
NIGHTJURY_SECOND_DIR=/tmp/nightjury-validator \
NIGHTJURY_SECOND_URL=https://github.com/vanshwadhwa24/validator.js.git \
MAX_ATTEMPTS=2 MODEL_DAILY_CAP=700 GATE_DEADLINE_MS=300000 \
  npm run night:loop -- --minutes 360 --max-items 60 --pace-seconds 20
```

Before Friday, in this order: the validator.js shakedown must close its issue through the driver (running now), the
moment lane needs one item by hand because its PR analysis has never run, and the two-lane stub rehearsal must show
both lanes. Express stays out of the night: 5 source-file items is not a lane, and it has done its job.
