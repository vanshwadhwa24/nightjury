# Demo script (target 2:50, hard limit 3:00)

The rule for this video: every claim on screen is a command whose output is also on screen. No mockups, no
"imagine that". Where a number is quoted it is a number from `runs/<id>/ledger.jsonl`.

## 0:00-0:20 - The problem, in one breath

Screen: `README.md`, top.

> "An agent that works overnight is easy. An agent whose work you can believe at 8am is hard. NightJury is a
> night shift where no change ships on the agent's word. Every change is a claim, and a claim has to survive
> four things that did not make it."

## 0:20-0:45 - The four checks, as a table

Screen: `README.md`, the four-checks table; then `ARCHITECTURE.md` roles.

> "A deterministic anti-cheat audit with no model in it. A reproduction: for a bug or a vulnerability, a test
> that fails before the change and passes after. A prosecutor, a second agent whose job is to break the change.
> And the SonarQube gate, which is the only thing allowed to say yes."

## 0:45-1:35 - One real item, end to end

Screen: terminal, then the PR.

```bash
TARGET_DIR=/tmp/nightjury-target SONAR_PROJECT=vanshwadhwa24_marked \
  node src/cli.ts --issue AaKAKUjp5YKgPPERkDNT --until=merge
```

Let the verdict lines scroll, then stop on:

```
audit: pass files=src/Tokenizer.ts,test/unit/reproduce_s5332.test.js passed
reproduction: the suite with the new test exited 1 on the parent and 0 on the change
gate after 42s: OK
gate: OK; judge: refuse prosecution: verdict: no_refutation
```

> "The change is real, the reproduction is real - red before, green after - and the gate is green. And the crew
> still refused it, because for a vulnerability 'I could not break it' is not the same as 'it is proven'. That
> refusal is the product."

Screen: https://github.com/vanshwadhwa24/marked/pull/7 - the diff, the new test file, the green checks.

## 1:35-2:05 - The two things that make it a system, not a script

Screen: `omega delegated-work` gate record, then `runs/<id>/ledger.jsonl`.

> "The release gate is Omega's, not ours: patch captured, policy evaluated, review recorded, merge recorded,
> consolidation. The ledger is hash-chained, so the morning report cannot be edited after the fact - and it
> records refusals as loudly as promotions."

Screen: `node scripts/probe-workflow.mjs`

```
order: scout -> surgeon -> audit -> prosecutor -> judge -> publish -> merge -> verify
REACHED: the promotion path executes
```

> "The nine-role workflow runs on Omega's own runner, and this probe fails if the promotion path ever becomes
> unreachable - which it silently did once, and the probe is why it cannot again."

## 2:05-2:40 - The night

Screen: `runs/night-shift.log` (the six-hour run).

> "Six hours, unattended. The night has two stop conditions - a time budget and a daily model budget - and the
> closing line says which one stopped it. A rate-limited model is recorded as capacity with its reset time, not
> as a failure. Kill the process mid-item and it resumes from its own state: [cut to the plug test]."

## 2:40-2:55 - Close

Screen: `WINNING_CHECKLIST.md`.

> "Twelve of sixteen requirements are evidenced, each with a link or a command. The rest are the video you are
> watching and two forms. Built with Tirion writing every change, Omega as the runtime, SonarQube Cloud as the
> gate."

## What must be true before shooting

1. A CLOSED issue through merge and verify (checklist #6) - otherwise the 0:45 block has no ending.
2. A six-hour `night-shift.log` with a stated stop condition (checklist #10).
3. The plug test recorded once (checklist #11).
4. Our own repo's SonarQube gate green, or the segment explains it on screen (currently ERROR, 17 issues).
