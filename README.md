# NightJury

**An autonomous night shift that only ships code it can prove.**

Every change an agent makes here is treated as a claim, not a result. A change is promoted only when it survives
four independent checks, and every verdict, refusals included, is written to a hash-chained ledger that the
morning report is generated from.

Built for the [WeMakeDevs Night Shift 2026](https://www.wemakedevs.org/hackathons/nightshift) hackathon, with
Tirion (Sonar's coding agent) as the writer, Omega (Future AGI) as the durable runtime, and SonarQube Cloud as the
only authority allowed to merge.


## How to run it

Three entry points, and only the first one starts a night:

| Command | What it is |
|---|---|
| `npm run night:loop` | **Starts a night.** `src/night.ts`: a lease, a time budget, a resumable queue across both targets, a daily model budget, a pacer, and `runs/night-shift.log`. This is the six-hour run. |
| `npm run night:workflow` | One item as an Omega workflow (`src/workflow-run.ts`): named roles, checkpoints, tool journal. Use it to watch the orchestration; it does not own the clock. |
| `npm run night` | One item, end to end, in the plain stage runner (`src/cli.ts --until=verify`). Use it to debug a single stage. |

Before either of the first two: `npm ci`, and a `.nightjury/` directory in `$HOME` with `gemini.key`, `gh.token` and
`sonar.token` (mode 600). Then `npm run night:loop -- --minutes 360`.

The workflow's promotion path is proven by `node scripts/probe-workflow.mjs`, which runs the real graph on Omega's
runner with stub tools and fails if `publish`, `merge` or `verify` never execute.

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

Under construction during the hackathon window (17-23 December 2026). `EXECUTION_LOG.md` is the record of what
actually works, with the command and its result for each step. `WINNING_CHECKLIST.md` tracks every mandatory
requirement and the evidence for it.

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
