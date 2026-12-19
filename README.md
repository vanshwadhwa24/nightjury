# NightJury

**An autonomous night shift that only ships code it can prove.**

Every change an agent makes here is treated as a claim, not a result. A change is promoted only when it survives
four independent checks, and every verdict, refusals included, is written to a hash-chained ledger that the
morning report is generated from.

Built for the [WeMakeDevs Night Shift 2026](https://www.wemakedevs.org/hackathons/nightshift) hackathon, with
Tirion (Sonar's coding agent) as the writer, Omega (Future AGI) as the durable runtime, and SonarQube Cloud as the
only authority allowed to merge.


## How to run it

Requirements: Node 22+, `git`, and three CLIs on `PATH` - `tirion`, `omega`, and nothing else. No build step.

```bash
git clone https://github.com/vanshwadhwa24/nightjury && cd nightjury
npm ci
mkdir -p ~/.nightjury && chmod 700 ~/.nightjury
printf '%s' "$GEMINI_API_KEY" > ~/.nightjury/gemini.key   # mode 600
printf '%s' "$GITHUB_TOKEN"   > ~/.nightjury/gh.token
printf '%s' "$SONAR_TOKEN"    > ~/.nightjury/sonar.token
chmod 600 ~/.nightjury/*
```

Three entry points, and only the first one starts a night:

| Command | What it is |
|---|---|
| `npm run night:loop` | **Starts a night.** `src/night.ts`: a lease, a time budget, a resumable queue across both targets, a daily model budget, a pacer, and `runs/night-shift.log`. This is the six-hour run. |
| `npm run night:workflow` | One item as an Omega workflow (`src/workflow-run.ts`): named roles, checkpoints, tool journal. Use it to watch the orchestration; it does not own the clock. |
| `npm run night` | One item, end to end, in the plain stage runner (`src/cli.ts --until=verify`). Use it to debug a single stage. |

### How the six-hour night runs on this box

This box does not keep a process alive between an agent's turns, so the night is a chain of ~30-minute sessions
rather than one long process. A scheduled wake starts the driver, the driver works items until the turn ends, and
the next wake starts it again: it takes over the lease, refills from the persisted queue and resumes the item that
was in flight, because `night.ts` looks for a run of that issue that never reached a verdict before it starts a new
one. The night log shows this plainly - a `night starts: session N` line and a lease takeover per session.

The result is six continuous hours across a restart every 30 to 50 minutes, recovered from each time, with no
completed work repeated: on 19 December that was nine sessions, each one started by a scheduled wake and nothing
else, and the log's first session line to its last item's end is 6h02m57s. That is a weaker thing than a single
uninterrupted process and a stronger thing than a system that has never been restarted; it is described here rather
than left to be discovered in the log.

The night itself has a written procedure - the checks before it, the command, the checkpoints and the morning
after - in `NIGHT_RUNBOOK.md`. The morning report is generated from the run directories and the night log, never
from a model's summary of them: `node scripts/morning-report.mjs --since <ISO>`.

A night, with the budget it will stop on:

```bash
npm run night:loop -- --minutes 360 --max-items 30 --pace 30
```

Environment the runner reads (all optional except the tokens):

| Variable | Meaning |
|---|---|
| `TARGET_DIR`, `TARGET_URL`, `TARGET_BASE` | The clone the crew works in, its fork URL, and the branch PRs target |
| `SONAR_PROJECT` | The SonarQube Cloud project key the gate is read from |
| `TIRION_MODEL`, `PROSECUTOR_MODEL` | Which model writes the change and which one attacks it |
| `SURGEON_TIMEOUT_SECONDS`, `PROSECUTOR_TIMEOUT_SECONDS` | Per-session caps; a strong model needs more than a lite one |
| `MAX_ATTEMPTS` | How many times a refused item is re-briefed with the refusal as a constraint |
| `--check` | The commands that execute the target's tests (defaults are read from its `package.json`) |
| `NIGHTJURY_SECOND_PROJECT`, `NIGHTJURY_SECOND_DIR`, `NIGHTJURY_SECOND_URL` | A second lane for the night. Set to `vanshwadhwa24_nightjury` and the crew works its own repository: its own SonarQube issues, its own quality gate |

One item, by hand, against a fork:

```bash
TARGET_DIR=/tmp/nightjury-target SONAR_PROJECT=vanshwadhwa24_marked \
  node src/cli.ts --issue AaKAKUjp5YKgPPERkDNT --until=merge
```

Omega is not decoration and it is not only the workflow runner: every item that got as far as the audit went through
Omega three times - patch capture, patch policy, release gate - and every merge rested on a receipt Omega's validator
passed. Nine of the 18 December run's fourteen runs carry that receipt; the other five never reached the judge, and
`ARCHITECTURE.md` lists which and why, primitive by primitive, under "What the night actually ran, and why the driver is
bespoke".

The workflow's promotion path is proven by `node scripts/probe-workflow.mjs`, which runs the real graph on Omega's
runner with stub tools and fails if `publish`, `merge` or `verify` never execute.

Every claim in this file has a run behind it in `runs/`: the hash-chained ledger, the run state, the Omega receipt
and `runs/night-shift.log`, which is the night's own timeline. `runs/README.md` says what is published there and
what deliberately is not.

## What a run looks like

Real output from the S5332 attempt on the marked fork (`runs/run-2026-12-16T23-41-26-888Z`), trimmed to the
verdict lines:

```
item typescript-s5332-src-tokenizer-ts-1498 (typescript:S5332 at src/Tokenizer.ts:1498) base 05f6b540
surgeon: completed session=sess_b40823fea9b98b8d cost=$0.0262
audit: pass files=src/Tokenizer.ts,test/unit/reproduce_s5332.test.js passed
patch odw-... policy passed (low)
commit: 5b8135d263fe6e541a8e5dfd88ae4488f00849ae
reproduction: the suite with the new test exited 1 on the parent and 0 on the change
prosecutor: no_refutation ...
pushed 5b8135d2 to vanshwadhwa24/marked night/typescript-s5332-src-tokenizer-ts-1498-attempt-1
pull request #7 https://github.com/vanshwadhwa24/marked/pull/7
gate after 42s: OK
gate: OK; judge: refuse prosecution: verdict: no_refutation
proof: rejected, receipt status failed; release gate: blocked (exit 1)
```

That is the product in one block: a change that passed the audit, carried a reproduction that went red on the
parent and green on the change, and was still refused, because for a vulnerability "I could not break it" is not
the same as "it is proven". Every line above is in `runs/<id>/ledger.jsonl` with its actor and reason.

## The four checks

| Check | Who does it | What it proves |
|---|---|---|
| Anti-cheat audit | Deterministic rules, no model | The change did not lower the bar: no `// NOSONAR`, no skipped or weakened tests, no threshold or config edits, no dependency changes, no scope creep |
| Reproduction | The orchestrator, on parent and child commits | For a bug or vulnerability: a test fails before the change and passes after. For a code smell: behaviour is preserved, the full suite is green on both |
| Prosecutor | A second Tirion session, adversarial | An independent agent tried to write a test that proves the change wrong, and failed to |
| SonarQube gate | SonarQube Cloud, via the quality gate | The change is acceptable to the same gate a human would be held to |

Only then does Omega's release gate promote it, and only then does the ledger record a promotion.

## Why

The hard part of an overnight agent is not doing the work, it is believing it. This project is an argument that
the answer is structural: make the agent's own word worthless, and make every claim survive something that did
not make it.

## Status

Built and run, twice, both times unattended.

**19 December, the qualifying run: nine pre-scheduled sessions across six hours with no operator input.** From
16:06:49 to 22:09:46 IST, six hours two minutes fifty-seven seconds. Every session was started by its own scheduled
wake and nothing else: no queue edit, no environment change, no restart, no hand-merge between the first session
line and the last item's end. The nine sessions hold 31m44s of driver time between them; the other 5h31m is the gap
from one session's end to the next wake, which is what a one-item cap on a 45-minute cadence looks like, and the log
shows every gap rather than hiding it behind the span.

It started nine items, merged three whose issues SonarQube then reported CLOSED (`6810aafa` isTaxID, `e77568f2`
isVAT, `98a6dbfb` isLuhnNumber), parked three with the reason recorded, and found three already closed before it
reached them. Those three merges closed six Sonar issues between them, and Sonar's close timestamps say which: two on isTaxID
(SICMF and SICMG, both closed on the 10:38:52Z analysis), three on isVAT (SICLI, SICLJ and SICLK, all on the
14:25:09Z analysis) and one on isLuhnNumber (SICLM, 16:39:05Z). The log's counter also reads six, and it is the same
six: the three later sessions that found their issue already closed had found issues the night's own earlier merges
had closed. A seventh isVAT issue, SICLH, is closed too, but on 2026-12-17T13:39:58Z by the fork's base commit, a
day and a half before the night, so it is not the night's.

A seventh closure on the same project came after the window, and it belongs to the repair rather than the night:
`AaKDyIYfEaoLVsoSICLi`, closed at 2026-12-19T17:24:45Z by the fix that proved the stale-base defect - pull request
#26, merged as `868d6686`, the same item that had failed three times during the night. Six during the night, one more
afterwards.

Cost $0.30. `runs/night-shift.log` carries all nine `night starts` lines with the wake that started each one.

The queue the night drew from was filled once, at 15:26, before the log was opened, so that fill is not a line in
the log: what the log can prove is that no fill happened inside the window.

**18 December, the first run.** From 22:56 to 05:01 IST, six hours and four minutes across sixteen driver sessions:
17 items started, 4 pull requests merged, 5 issues closed by SonarQube on analyses containing those merges. Four
items parked with the auditor's reasons, two of them rules that needed judgement rather than a replacement, which is
the honest edge of what this crew can do yet.

The night of 19 December also exposed three defects, all fixed since. Every branch it cut came from
`baseSha 6b9294f2`, a fork commit from 17 December: the clone is made once and was never fetched again, so an earlier
merge that had fixed `isTaxID.js` at lines 950 and 965 was missing from every later branch on that file, SonarQube's
pull-request analysis still saw those issues open, and the gate failed on `new_maintainability_rating`. The tests and
the prosecutor were right; the base was stale. The clone is now fetched before a branch is cut and the base is
`origin/<TARGET_BASE>` (`src/git.ts`, `src/cli.ts`), proven on the item that had failed three times: cut from
`98a6dbfb`, pull request #26, gate `OK`, merged as `868d6686`, issue `CLOSED (FIXED)`.

Second, a file carrying more findings than the ladder has attempts produced three near-identical attempts per line,
and every attempt the prosecutor could not attack still opened a pull request; twelve of those were left open on
`isTaxID.js`. They are closed now, each with the reason it did not merge, and the publisher opens a pull request only
for an attempt the judge could actually promote (commit `2a17866`). Third, a file with more findings than attempts now
gets one attempt, and the log says so when it stops.

`runs/MORNING_REPORT.md` is the night in numbers, generated from the ledgers rather than written about them.
`EXECUTION_LOG.md` is the record of what actually works, with the command and its result for each step, including the
five things that were wrong during the night and when each was fixed. `WINNING_CHECKLIST.md` tracks every mandatory
requirement and the evidence for it.

## AI tools used, besides Tirion

Tirion is the only agent that writes code. These are the other AI tools in the loop, listed because the hackathon
asks for them:

- **Gemini 3.5 Flash Lite**, through Tirion's Google provider profile, for both the surgeon and the prosecutor
  (`TIRION_MODEL` and `PROSECUTOR_MODEL`). Tirion calls it; the crew never calls a model directly.
- **Instinct**, the assistant that ran the night's schedule: it created the nine wakes, started each session and read
  the log, and wrote the documents in this repository. It never wrote or merged a change, and every claim it makes is
  generated from `runs/` rather than remembered.
- **A text-to-speech voice** for the demo video's narration. The frames are rendered from the records by
  `scripts/demo-video.py`; no footage is screen-recorded.

No other model or service touches the code path. The anti-cheat audit is deterministic rules with no model in it, and
SonarQube Cloud is the only authority allowed to call an issue closed.

## Layout

- `STRATEGY.md` - problem, competing ideas, scoring, the decisions and why
- `ARCHITECTURE.md` - roles, flow, persistence, recovery, and the call budget the free tier forces
- `EXECUTION_LOG.md` - timestamped milestones with real command output
- `WINNING_CHECKLIST.md` - requirement by requirement, with evidence
- `NEXT_ACTIONS.md` - the next action, blockers, and the handoff note
- `docs-prompts/` - the briefs each agent runs on
- `docs-schemas/` - the JSON contracts (Tirion output schema, work item, ledger entry)
- `docs-rules-anticheat.json` - the deterministic rule set

## Licence

MIT.
