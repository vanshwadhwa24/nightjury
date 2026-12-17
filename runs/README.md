# What is in `runs/`, and what is deliberately not

`runs/` is the evidence behind every claim in `README.md`, `WINNING_CHECKLIST.md` and `EXECUTION_LOG.md`. It is
published so a reader can check the work instead of trusting the write-up, and it is deliberately partial.

**Published**, per run:

| File | What it proves |
|---|---|
| `ledger.jsonl` | the hash-chained record: every stage, its actor, its reason, refusals included |
| `state.json` | the run's own state after each stage: item, base sha, commit, gate sha, verdict, cost |
| `receipt.json` | Omega's `omega-evidence-proof/v0` receipt, where a promotion produced one |
| `runs/night-shift.log` | the driver's timeline, one timestamped line per event |
| `runs/rehearsal.log` | **stub only**: `NIGHT_STUB_SECONDS` rehearsal, no model call, no issue closed. Never counted as work |

**Not published**, and still on the build box: `prompt-attempt-*.md` (the surgeon's brief, which quotes the target's
source around the defect), `surgeon-attempt-*.json` and `prosecutor-attempt-*.json` (raw model sessions, token
counts, session ids) and `*-workflow.json` (full workflow dumps). They are working files; the ledger already carries
the verdict each one produced. `.gitignore` keeps them out.

Nothing in the published set contains a credential, an email address or a phone number. That was checked by
pattern across the tracked tree and the whole pushed history, and by matching the three credential values this box
holds against every tracked file, before this directory was published.
