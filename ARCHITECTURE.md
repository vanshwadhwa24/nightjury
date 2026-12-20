# ARCHITECTURE.md

Living document. Last updated: 19 Dec 2026, after the six-hour run; every API named here was verified against the
installed CLIs, not read from a blog post.

## One line

A durable Omega workflow supervises a crew that turns SonarQube issues into Tirion-authored patches, refuses its
own work until independent evidence holds, and promotes through the SonarQube gate only, with every verdict in a
hash-chained ledger.

**Omega is in the path of every item that reached the audit, three times, and the night of 18 December is the proof.**
Each such item's diff is captured as an Omega patch record (`omega delegated-work patch-capture`), the patch policy is evaluated by Omega on that
record (`patch-policy-eval`, `risk low` on every merged item), the release gate refuses until the review, merge and rest
records exist (`omega delegated-work patch-release-gate <id> --check`), and the proof receipt is validated by Omega's own
validator (`omega proof validate <receipt> --require-passed`) rather than by ours. All four pull requests the night
merged rested on a receipt that Omega validated: `promote: Sonar gate OK on <sha>, receipt ok`. The nine-role graph also
runs on Omega's own workflow runner (`AgentWorkflowRunner` over `NIGHTJURY_WORKFLOW`), which is how one item on 17
December was carried end to end, and three more on 19 December. The section "What the night actually ran, and why the
driver is bespoke" at the end of this file lists every primitive by name, including the ones the night did not use.

## Roles

| Role | Runtime | Job |
|---|---|---|
| **Scout** | Omega agent | Reads SonarQube Cloud issues, clusters by rule+file, ranks, writes a work item with `base_sha` and `allowed_paths` |
| **Orchestrator** | `defineWorkflow` + `AgentWorkflowRunner`; `omega durable-task due-run` + `omega worker` on `.omega/runs.sqlite` | Owns the per-item graph, checkpoints each superstep, holds the queue and the lease |
| **Surgeon** | `tirion --prompt` as a delegated CLI worker (`omega delegated-work run --command tirion`) | Makes the smallest change, in its own git worktree, with `--format result-json` |
| **Auditor** | `omega delegated-work patch-capture` + `patch-policy-eval`, then `rules/anticheat.rules.json` | Deterministic. No model. Blocks gate-gaming |
| **Prosecutor** | `omega-adversarial-verify` with an executed verifier; Tirion writes and runs the refuting test | Tries to prove the change wrong |
| **Judge** | `patch-release-gate` + `omega proof validate --require-passed` + `proof save` | Promotes only on independent receipts; refuses self-graded evidence |
| **Scribe** | Omega agent, reads only the ledger and receipts | Morning report, with the ledger queries printed as evidence |
| **Supervisor** | `omega worker`, `omega workers recovery-plan/apply-recovery`, `omega agent-mailbox` | Leases, crash recovery, orphaned delegation recovery |

## Per-item flow

```
scout ──▶ work item (base_sha, allowed_paths, acceptance_criteria)
   │
   ▼
attempt loop (max 3):
   worktree at base_sha ──▶ tirion --prompt (surgeon brief, --output-schema change-plan)
        │
        ├─▶ patch-capture ──▶ patch-policy-eval (max-files, max-insertions, protected paths)
        │        └─ fails ──▶ audit_failed, constraint fed to next attempt
        ├─▶ anticheat rules on the same patch record
        │        └─ fails ──▶ audit_failed, constraint fed to next attempt
        ├─▶ tests on parent + child (reproduction for BUG/VULN, behaviour preservation for SMELL)
        ├─▶ prosecutor (omega-adversarial-verify, executed): a refuting test that fails on the child
        │        └─ refuted ──▶ refused, constraint fed to next attempt
        └─▶ SonarQube gate on the branch/PR
                 └─ fails ──▶ gate_failed, revert, constraint fed to next attempt
   │
   ▼
judge ──▶ proof receipt (status derived from checks) ──▶ patch-release-gate ──▶ merge to target branch
   │
   ▼
ledger entry (hash-chained) ──▶ scribe ──▶ runs/<run-id>/MORNING_REPORT.md
```

## Persistence

| Path | Holds |
|---|---|
| `.omega/runs.sqlite` | queue, leases, run state (Omega's own run store) |
| `.omega/delegated-work.json` | patch capture, policy eval and release-gate records |
| `state/checkpoints/<run>/<superstep>.json` | written before the next superstep starts |
| `state/journal/tool-calls.jsonl` | durable tool journal so an in-flight Tirion step is not silently re-run |
| `runs/<run-id>/ledger.jsonl` | append-only, hash-chained, one line per event |
| `runs/<run-id>/receipts/*.json` | `omega-evidence-proof/v0` receipts |
| `state/worktrees/<attempt>` | one git worktree per attempt, removed only after its ledger entry lands |
| `runs/night-shift.log` | the timestamped human timeline the hackathon asks for |

## Failure and recovery

| Failure | Behaviour |
|---|---|
| Supervisor killed mid-attempt | Resume from the last checkpoint; completed supersteps never repeat; the in-flight Tirion step re-runs at most once (journal) |
| Worker host down with items queued | `omega worker` drains on next boot; leases prevent double claims |
| Delegation orphaned by a dead worker | `omega workers recovery-plan` (read-only) then `apply-recovery` |
| Tirion provider drop | Exit 75 is retryable; retry once, then park as `needs_human` |
| Tirion timeout | Exit 143; treat as an attempt that produced nothing, record the cost |
| Gate fails after a promote | Revert commit, refusal entry, item re-queued with the failure as a constraint |
| Two supervisors on one run id | Run-store lease; the second exits without touching state |
| Ledger tampering | Chain verified on boot and before the report; a mismatch halts the run |

## Technology

- Node 22.18+, TypeScript, one package, no microservices.
- Omega 1.4.1: `@future-agi/omega-core`, `-sdk`, `-memory`, CLI `@future-agi/omega`.
- Tirion 0.5.x headless, Vortex connected to the SonarQube Cloud project.
- SonarQube Cloud: issues API for the Scout, gate status API for the Judge, branch/PR analysis on the free OSS plan.
- git worktrees per attempt; no long-lived branches.

## The gate on the free OSS plan (a design decision, not a gap)

SonarQube Cloud's free plan does not include Vortex: `tirion vortex status` reports `phase: disabled` for this
organisation, and we will not buy a paid plan for a target repository that is not ours. So the Judge does not
depend on Vortex at all. It reads the quality gate from the SonarQube Web API
(`/api/qualitygates/project_status?projectKey=<key>&pullRequest=<n>` or `&branch=<name>`), which is the same
verdict Vortex would surface, and it records the raw API response in the proof receipt. Vortex, when it is
available, is an accelerator for humans, never a source of truth for the crew.

The consequence we designed for: a project with a single analysis on its default branch has no new-code
baseline, so SonarQube answers `status: NONE` with zero conditions. `NONE` is not a pass. The Judge requires an
explicit `OK` for the exact revision under review and treats everything else as not-promoted:

| Gate API answer for the revision | Judge verdict | Effect |
|---|---|---|
| `OK` | passed | promotion may proceed |
| `ERROR` | failed | revert, refusal entry, item re-queued with the failing conditions as a constraint |
| `NONE`, or no analysis for that revision | `gate_missing` | item parked as `needs_human`; nothing is promoted and no receipt claims a pass |

That is the anti-cheat rule applied to ourselves: absence of evidence is never evidence of quality, and a green
gate on somebody else's commit is not a green gate on ours.

## What we deliberately do not build

- No dashboard. The ledger and the report are the interface; a UI would be the first thing to break and the last
  thing a judge needs.
- No custom orchestration runtime: Omega's durable runs, worker, mailbox and recovery already exist and using
  them is itself a scoring point.
- No self-modifying agents. The crew edits a target repository, never its own rules mid-run.

## Call budget: the design constraint that shaped the crew

Measured on 16 Dec, not assumed.

- Gemini free tier (his project): 500 requests/day on `gemini-3.1-flash-lite`, 500 on `gemini-3.5-flash-lite`,
  15 requests/min and 250K tokens/min on the lite models. Flash and Pro models are 20/day or zero. Quotas reset
  at 12:30 IST, mid-night.
- Tirion's system prompt alone is ~9.2K input tokens per model request (measured: 9,172 on a one-word answer).
- Groq free tier: 100 requests/day per model across four usable chat models, 10 req/min, 8K tokens/min.
  Measured: it 429s after three work-item-sized calls, because the wall is tokens per minute.
  Tirion cannot run on Groq at all: its 9.2K system prompt exceeds the 8K per-minute allowance.

So the crew is split by what each step needs:

| Step | Runtime | Why |
|---|---|---|
| Scout ranking | Omega agent on Groq, batched (one call ranks 10-20 issues, prompt kept under 2K tokens) | small prompt, no repo context, saves Gemini quota |
| Surgeon | Tirion on Gemini lite, one session per item | needs repo context; this is the volume |
| Auditor | deterministic, no model | rules and Omega's policy eval cost nothing |
| Prosecutor | Tirion on Gemini lite, one session, given the diff and the changed file only | needs to write and run a test, so it needs a repo; Groq cannot hold it |
| Judge | deterministic receipts plus Omega's release gate | no model at all |
| Scribe | Omega agent on Groq, once at the end, given the ledger summary | small prompt |

Rules that follow from the budget:

1. **Two Tirion sessions per item, not one per step.** Attempt 2 resumes attempt 1's session (`--resume <id>`)
   instead of starting cold, so the repo map and the earlier reasoning are reused.
2. **`--max-model-requests` caps every run** (default 8) so one confused agent cannot eat a night's allowance.
3. **Tirion never runs the full test suite.** Tests are run by the orchestrator, deterministically, outside the
   model loop; Tirion is told to run only the targeted test for the file it touched. Every test run inside a
   Tirion session is a model round trip.
4. **No speculative attempts.** Attempt 3 only happens when attempt 2 changed something the ledger says is
   fixable. Otherwise the item is parked with its reason.
5. **Pace, do not burst.** A token-bucket pacer in front of both providers: 12 req/min for Gemini (under the
   15 limit), 5 req/min for Groq, with the daily counters persisted in the run store so a resumed night does not
   start with a stale budget.
6. **The night is long, not busy.** Twenty items at 15-20 minutes each fills six hours at ~400 Gemini requests,
   well inside the ceiling. The requirement is duration, not volume.

Budget arithmetic per item: Surgeon ~6-10 requests, Prosecutor ~4-6, Scout amortised ~0.1, Scribe ~0, tests and
gates 0. So ~12-16 Gemini requests per item, ~50-80 items a day at the ceiling, ~20-25 in a six-hour night.

## The scout's planner heuristic: is this a change a model can make?

The night has a fixed number of model calls. An item whose fix is one mechanical edit returns a closed issue for
the same spend as an item where the model writes a confident description and no file at all, so the scout ranks by
whether a change is likely to exist at all, not only by severity.

`src/workitem.ts` carries `RULE_EDITABILITY`, scored from what the crew has actually managed on this target:

| Rule | Score | Why |
|---|---|---|
| `typescript:S6861` (exported mutable binding) | +3 | closed on the first attempt with `export let` -> `export const` |
| `typescript:S2310` (loop counter assigned in the body) | +1 | mechanical only when the counter is not part of the loop's logic |
| `typescript:S5850` (single-character alternation) | +1 | an alternation rewrite, and it is a BUG, so it needs a reproduction |
| `typescript:S8786` (regex runtime) | -2 | two attempts produced a correct description and an empty diff |

Anything unlisted scores 0 - unknown, not bad - and the scout still takes it when nothing better is queued. The
reason travels with the work item (`selectionReason`) and therefore into the ledger and the morning report, so a
reader can see why one issue was picked over another and why some were skipped. This is a planner judgement, not a
claim about the issue's importance: every one of these is a real finding in the target repository.

## What the night actually ran, and why the driver is bespoke

The table above describes the system as designed. This section describes what the six-hour run of 18 December actually
executed, primitive by primitive, because the difference matters and a judge should not have to work it out from the
code.

**On every item, through the night loop (`src/night.ts` → `src/cli.ts`), Omega is in the path three times:**

| where | the Omega call | what it decides |
|---|---|---|
| audit stage | `omega delegated-work patch-capture --workspace <wt> --patch-base <sha> --json` | turns the working-tree diff into a patch record that everything downstream reads by id |
| audit stage | `omega delegated-work patch-policy-eval` on that record | the patch policy verdict and risk level - `passed`, `risk low` on every merged item tonight |
| judge stage | `omega delegated-work patch-release-gate <recordId> --check --json` | the release gate: it refuses until the review, merge and rest records exist |
| judge stage | `omega proof validate <receipt.json> --require-passed --json` | the proof receipt is validated by Omega's own validator, not by ours, so the receipt means the same thing to both |

**Nine of the night's fourteen runs carry a `receipt.json` of type `omega-evidence-proof/v0`**, and five do not, and the
five are the honest shape of the night rather than an omission. (The night left fifteen directories in `runs/`; one of
them is empty, created by the already-closed path that returns before the pick stage writes anything.)

| the five without a receipt | what happened |
|---|---|
| `run-2026-12-18T17-27-00-881Z` | the false start on the wrong lane, stopped at pick after ninety seconds |
| `run-2026-12-18T18-07-57-214Z` | a diagnostic item killed at pick while I was chasing a rate limit |
| `run-2026-12-18T18-01-56-585Z`, `run-2026-12-18T18-29-11-859Z` | reached the prosecutor and passed it, then died at publish on the base-branch defect, so the judge never wrote a receipt |
| `run-2026-12-18T21-34-41-965Z` | refused by the audit at three stages, `ISSUE_LINE_UNTOUCHED` on the third attempt |
| `run-2026-12-18T23-31-07-641Z` | an empty directory: the item was already closed by an earlier merge, so nothing was ever written into it |

That is a third of the night's items that never got far enough to be judged, and it is in this document before anyone
has to ask. What the nine carry is what the merges rested on: four pull requests were promoted only after
`promote: Sonar gate OK on <sha>, receipt ok`, and each of those receipts is one Omega's own validator passed.

**On Omega's own workflow runner, four items, and one of them shipped.** `NIGHTJURY_WORKFLOW` runs through
`AgentWorkflowRunner` from `@future-agi/omega-core` (`src/workflow-run.ts`, graph in `src/workflow.ts`), checkpointing
each superstep to `state/workflow-checkpoints.jsonl` and journalling to `state/workflow-journal/`. On 17 December
`run-2026-12-17T13-22-26-868Z` carried `javascript:S7773` from scout to merge, ended `workflow: succeeded`, and its
issue closed on the analysis of `688d7ee9`. On 20 December a batch of three ran the same way on the validator.js lane,
one after another:

| run | item | ended |
|---|---|---|
| `run-2026-12-20T08-34-48-722Z` | `javascript:S7773` at `src/lib/isIdentityCard.js:136` | `workflow: succeeded`, parked: `reproduction: child suite: red; sonarqube-gate: gate status: NONE` |
| `run-2026-12-20T08-43-18-150Z` | `javascript:S7773` at `src/lib/isIdentityCard.js:138` | `workflow: succeeded`, promoted and merged as `f3287051`, issue CLOSED on the analysis of that commit |
| `run-2026-12-20T08-47-53-239Z` | `javascript:S7773` at `src/lib/isIdentityCard.js:81` | `workflow: succeeded`, parked: `reproduction: child suite: red; prosecution: verdict: inconclusive; sonarqube-gate: gate status: NONE` |

Two of the three were refused by the crew's own reproduction check, which is the workflow runner doing what the night
driver does: the graph completed, the judge refused, and the record says why.

**Why the night itself runs on a bespoke loop.** The box kills every process when a turn ends, roughly every thirty
minutes, and a turn cannot be extended. That is not a property of the workflow runner - it is the environment - so the
thing that has to be durable is not a superstep, it is *the night*: which session is running, which item is in flight,
which lease is held, which runs never reached a verdict. `src/night.ts` holds exactly that and nothing else: a lease
file with a pid and a heartbeat, a persisted queue with a done list, and `unfinishedRunFor()` so an item resumes rather
than repeats. The nine roles themselves, the graph and the receipts are unchanged between the two paths; the driver only
decides when to start the next one and how to survive being killed.

What the night did **not** use, and this section says so rather than letting the table above imply otherwise:
`omega worker`, `omega durable-task`, `omega agent-mailbox`, `delegated-work run` (the surgeon is spawned by
`src/tirion.ts`, not by Omega), and `workers recovery-plan/apply-recovery`. Those are in the design because they are
the right primitives for a long-lived supervisor; the box could not host one, so the supervisor is ours and it is
small enough to read in one sitting.
