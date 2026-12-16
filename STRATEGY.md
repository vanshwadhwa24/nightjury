# STRATEGY.md

Living document. Last updated: 16 Dec 2026, before the hacking window opened.

## The problem we are actually solving

The Night Shift page says it plainly: "The hard part is trusting what they did while nobody was watching." Every
starter idea on that page is about the chore (triage, dependencies, flaky tests, docs). Almost every submission
will build one of those and stop at "the agent did the chore". That is a solved shape: the agents exist, the
frameworks exist, and the demo is a dashboard of green ticks.

What is not solved is the part after the agent claims success: how a team decides whether to believe it.

## How the scorecard is built (verified from the official page, 16 Dec)

| Weight | Criterion |
|---|---|
| 25 | Tirion and SonarQube used well: Tirion central to how it was built, SonarQube issues found and fixed visibly, gate passing on real code |
| 25 | Omega used well: clear roles handing work over, progress saved with no finished work repeated after a restart, a long unattended run with a readable log |
| 20 | How well the two tools work together (Best tier: every change handed to Tirion, nothing merged until SonarQube passes) |
| 20 | Would a real team leave this running: the chore is real and the work can be trusted |
| 10 | Demo, 3 minutes, showing both tools and the pull-the-plug test |

45 of 100 points are about the two tools depending on each other, and 20 more are about trust. So the product is
distrust, not another repair crew.

## Competing ideas, scored on the real weights

Scores are per criterion out of 5, weighted into 100.

| Idea | T+S | Omega | Together | Trust | Demo | Total | Verdict |
|---|---|---|---|---|---|---|---|
| Plain tech-debt night crew | 4 | 3 | 4 | 3 | 3 | 69 | Rejected: the page's own example; differentiator collapses to prompt quality |
| Dependency night watch | 4 | 3 | 3 | 2 | 2 | 59 | Rejected: Renovate and Dependabot do it better |
| Flaky test hunter | 3 | 4 | 3 | 3 | 2 | 63 | Rejected as the core: nondeterministic, the demo can fail on camera |
| Issue triage desk | 3 | 3 | 3 | 3 | 3 | 60 | Rejected: crowded, one prompt reproduces it |
| PR babysitter | 3 | 3 | 3 | 3 | 3 | 60 | Rejected: existing review bots own it |
| Overnight incident watcher | 3 | 4 | 3 | 2 | 2 | 59 | Rejected: needs production logs we do not have |
| Docs drift fixer | 3 | 3 | 3 | 2 | 2 | 54 | Rejected: unverifiable, fails the trust criterion |
| Speculative fix racing | 4 | 4 | 4 | 3 | 4 | 76 | Kept as an optional second-attempt strategy, not the headline |
| Mutation-testing hardener | 3 | 4 | 3 | 4 | 3 | 69 | Rejected: mutation runs are slow, few items in six hours |
| Self-improving crew with expiring lessons | 3 | 5 | 3 | 3 | 2 | 68 | Kept as the refusal-to-constraint mechanism only |
| Root-cause clustering | 4 | 4 | 3 | 3 | 3 | 70 | Kept as the Scout's ranking heuristic only |
| Transactional night with rollback | 3 | 4 | 3 | 4 | 3 | 69 | Kept as a recovery rule |
| **NightJury** | 5 | 5 | 5 | 4 | 4 | **94** | Chosen |

## The selection

**NightJury.** Every change an agent makes is a claim, not a result. It must survive an anti-cheat audit, an
adversarial prosecutor that tries to break it, a reproduction or behaviour-preservation proof, and only then the
SonarQube quality gate. Every verdict, refusals included, goes into a hash-chained ledger, and the morning report
is generated from that ledger alone.

## Why this wins and the alternatives do not

- It answers the scorecard instead of the chore: the two tools are mutually dependent by construction (SonarQube
  is the only merge authority; Tirion is the only writer; Omega supervises and recovers).
- It is memorable in one sentence and has a demo moment nobody else will have: the system catching itself.
- It uses Omega's own primitives for their intended purpose (`patch-policy-eval`, `patch-release-gate`,
  `omega-adversarial-verify`, proof receipts, durable runs, worker recovery), which is what a Future AGI judge
  is looking for.
- Its honesty is structural: the morning report cannot claim more than the ledger holds, which is also the
  honest angle for the Best Morning Report bonus.

## Decisions already taken, with the reason

1. **Two proofs, not one.** Reproduction (a test that fails on the parent commit and passes on the child) for
   BUG and VULNERABILITY items; behaviour preservation (full suite green on both, plus the prosecutor) for
   CODE_SMELL. A smell has no defect to reproduce, so pretending otherwise would be theatre.
2. **Target repo chosen by measurement**: markedjs/marked (see measure/target-repos.md). Fast loop, green
   baseline, real code, no network in tests.
3. **Dogfood lane**: two items per night on NightJury's own repository, so "real code, real gate" is visible
   without argument.
4. **No pre-start code.** Nothing in any repository before 00:01 IST on 17 Dec.
5. **Tirion is the only writer.** Every code change goes through `tirion --prompt` with its session id and cost
   recorded. A hand edit is recorded as a hand edit; claiming otherwise would be fabrication.

## What would make us lose

- A six-hour run that is really a loop of three items. Mitigation: queue depth from the SonarQube API, measured
  per-item cost, and a stretch lane.
- A prosecutor that never catches anything and a demo that therefore has no moment. Mitigation: the ledger shows
  prosecutions that found nothing just as plainly, and the anti-cheat audit is deterministic, so a refusal is
  guaranteed to be demonstrable (a deliberate `// NOSONAR` attempt in a controlled test proves the auditor).
- Spending the week on the framework and not finishing the submission. Mitigation: the calendar in
  NEXT_ACTIONS.md, and submission artefacts started on day 3, not day 6.
