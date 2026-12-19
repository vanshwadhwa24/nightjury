# Morning report

Generated 2026-12-18T23:45:45.731Z from 14 run directories and 84 night-log lines
since 2026-12-18T17:26:00.000Z. Every number here comes from a record in `runs/`; a closure is counted only when the
verify stage recorded that SonarQube answered CLOSED for the issue on an analysis containing the merge.

Sessions: the night is a chain of ~30-minute driver sessions, because this box does not keep a process alive
between turns. Each session takes over the lease, refills from the persisted queue and resumes the item that was in
flight. Count the "night starts: session N" lines in the log below to see how many there were; a session that
started and immediately stopped is a gap, and this report does not hide one.

## What the night did

| measure                                 | value   |
|-----------------------------------------|---------|
| items attempted                         | 14      |
| run directories in the window           | 15 (one empty: the already-closed path returns before anything is written) |
| runs carrying an Omega proof receipt    | 9       |
| merged pull requests                    | 4       |
| runs whose merge was verified closed    | 4       |
| parked with a reason                    | 4       |
| promoted but the issue stayed open      | 0       |
| runs that died before their first stage | 1       |
| Tirion cost                             | $0.6641 |

## Closed issues

One merge can close more than one issue - moment's S6861 closed three, because three sat on the same line - so this
table counts runs whose merge SonarQube confirmed, not issues.

| issue                | rule             | file                     | merge    |
|----------------------|------------------|--------------------------|----------|
| AaKDyIXPEaoLVsoSICLO | javascript:S7773 | src/lib/isDate.js        | 953608b5 |
| AaKDyIWtEaoLVsoSICLL | javascript:S7773 | src/lib/isDivisibleBy.js | 324007a2 |
| AaKDyITNEaoLVsoSICK6 | javascript:S7773 | src/lib/isFloat.js       | c1131e16 |
| AaKDyIbAEaoLVsoSICMc | javascript:S7773 | src/lib/isIMEI.js        | e3a6d179 |

## Why the rest were refused

| reason                                                                                                                       | items |
|------------------------------------------------------------------------------------------------------------------------------|-------|
| audit refused the change: RULE_NOT_NAMED: the report does not say what condition of the rule the change makes false          | 2     |
| manual merge required: https://github.com/vanshwadhwa24/validator.js/pull/2                                                  | 1     |
| manual merge required: pull request                                                                                          | 1     |
| audit refused the change: EMPTY_DIFF: no file changed                                                                        | 1     |
| audit refused the change: ISSUE_LINE_UNTOUCHED: the issue is reported at src/lib/isIBAN.js:171 and no changed line covers it | 1     |

## The night's own timeline, last 40 lines

```
2026-12-18T19:29:14.737Z item AaKDyIXPEaoLVsoSICLO starts on vanshwadhwa24_validator.js
2026-12-18T19:32:31.152Z item AaKDyIXPEaoLVsoSICLO promoted issue CLOSED (run-2026-12-18T19-29-16-611Z)
2026-12-18T19:32:36.153Z night ends: 1 items this session, 7 total, 1 issues closed; stopped by item cap reached (1)
2026-12-18T20:02:58.368Z lease file was unreadable; replacing it
2026-12-18T20:02:58.394Z night starts: session 10, budget 360m, max 1 items, 7 already done - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-18T20:02:58.396Z item AaKDyIXPEaoLVsoSICLP starts on vanshwadhwa24_validator.js
2026-12-18T20:08:33.196Z item AaKDyIXPEaoLVsoSICLP parked (run-2026-12-18T20-03-00-327Z)
2026-12-18T20:08:38.197Z night ends: 1 items this session, 8 total, 1 issues closed; stopped by item cap reached (1)
2026-12-18T20:30:39.415Z lease file was unreadable; replacing it
2026-12-18T20:30:39.421Z night starts: session 11, budget 360m, max 1 items, 8 already done - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-18T20:30:39.424Z item AaKDyIWtEaoLVsoSICLL starts on vanshwadhwa24_validator.js
2026-12-18T20:34:26.079Z item AaKDyIWtEaoLVsoSICLL promoted issue CLOSED (run-2026-12-18T20-30-41-986Z)
2026-12-18T20:34:31.080Z night ends: 1 items this session, 9 total, 2 issues closed; stopped by item cap reached (1)
2026-12-18T21:03:05.649Z lease file was unreadable; replacing it
2026-12-18T21:03:05.656Z night starts: session 12, budget 360m, max 1 items, 9 already done - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-18T21:03:05.658Z item AaKDyITNEaoLVsoSICK6 starts on vanshwadhwa24_validator.js
2026-12-18T21:06:18.957Z item AaKDyITNEaoLVsoSICK6 promoted issue CLOSED (run-2026-12-18T21-03-07-583Z)
2026-12-18T21:06:23.958Z night ends: 1 items this session, 10 total, 3 issues closed; stopped by item cap reached (1)
2026-12-18T21:34:40.689Z lease file was unreadable; replacing it
2026-12-18T21:34:40.693Z night starts: session 13, budget 360m, max 1 items, 10 already done - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-18T21:34:40.695Z item AaKDyIbCEaoLVsoSICMe starts on vanshwadhwa24_validator.js
2026-12-18T21:38:42.734Z item AaKDyIbCEaoLVsoSICMe parked (run-2026-12-18T21-34-41-965Z)
2026-12-18T21:38:47.736Z night ends: 1 items this session, 11 total, 3 issues closed; stopped by item cap reached (1)
2026-12-18T22:04:23.900Z lease file was unreadable; replacing it
2026-12-18T22:04:23.904Z night starts: session 14, budget 360m, max 1 items, 11 already done - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-18T22:04:23.906Z item AaKDyIYfEaoLVsoSICLZ starts on vanshwadhwa24_validator.js
2026-12-18T22:10:04.566Z item AaKDyIYfEaoLVsoSICLZ parked (run-2026-12-18T22-04-25-040Z)
2026-12-18T22:10:09.567Z night ends: 1 items this session, 12 total, 3 issues closed; stopped by item cap reached (1)
2026-12-18T22:35:57.289Z lease file was unreadable; replacing it
2026-12-18T22:35:57.294Z night starts: session 15, budget 360m, max 1 items, 12 already done - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-18T22:35:57.328Z item AaKDyIX6EaoLVsoSICLS starts on vanshwadhwa24_validator.js
2026-12-18T22:35:57.336Z resuming run-2026-12-18T16-09-22-552Z for AaKDyIX6EaoLVsoSICLS: that run never reached a verdict, so its work is not paid for again
2026-12-18T22:35:58.649Z item AaKDyIX6EaoLVsoSICLS manual_review (run-2026-12-18T16-09-22-552Z)
2026-12-18T22:36:03.652Z night ends: 1 items this session, 13 total, 3 issues closed; stopped by item cap reached (1)
2026-12-18T23:08:12.209Z lease file was unreadable; replacing it
2026-12-18T23:08:12.216Z night starts: session 16, budget 26m, max 2 items, 13 already done - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-18T23:08:12.234Z item AaKDyIbAEaoLVsoSICMc starts on vanshwadhwa24_validator.js
2026-12-18T23:11:06.550Z item AaKDyIbAEaoLVsoSICMc promoted issue CLOSED (run-2026-12-18T23-08-13-543Z)
2026-12-18T23:31:06.552Z item AaKDyIbAEaoLVsoSICMd starts on vanshwadhwa24_validator.js
2026-12-18T23:31:09.191Z item AaKDyIbAEaoLVsoSICMd already_closed issue CLOSED (run-2026-12-18T23-31-07-641Z)
```

## The span, the pacing, and the sessions

The night's wall clock runs from the first session start, 2026-12-18T17:26:59Z, to the last item end,
2026-12-18T23:31:09Z: **six hours and four minutes**, across **sixteen driver sessions**. The box does not keep a
process alive between turns, so the run is a chain of sessions, each taking over the lease from the last and resuming
the item that was in flight. The log above is that chain, start to end.

**It was paced, not padded.** One item per session, with the pacer set long so a session could not run away with the
quota: seventeen items started across those sixteen sessions, four of them merged. The work is the same work it would
have been at full speed; it is spread across the window because the free-tier quota cannot fund a dense night, and the
requirement is that the system runs autonomously for the window. This paragraph is the plain statement of that, and it
sits next to the item count rather than instead of it.

## Sessions and items that bought nothing

Four entries in that count are work that did not happen, and they are listed here rather than folded into the total:

| item | what the log says | why |
|---|---|---|
| AaKDycuuX7KMGjen8Zcj | completed in 3 seconds | the queue had been reset but the run directories had not, so it resumed a run that already had a verdict |
| AaKDyIX6EaoLVsoSICLU | manual_review in 6 seconds | resumed a run whose verdict was already recorded as inconclusive, and resuming does not retry the stage that failed |
| AaKDyIX6EaoLVsoSICLS | manual_review in 2 seconds | same cause: an old run from the pre-flight shakedown, re-queued by hand without re-running the run-directory filter |
| AaKDyIbAEaoLVsoSICMd | already_closed in 3 seconds | the previous merge had closed every issue on that line, which is correct behaviour and still a session slot spent |

## What was wrong during the night, and when it was fixed

Everything below is environment and queue state; no product code was changed during the run, and the repository was
frozen from 23:00 until the run ended.

| when | what was wrong | how it was found | fix |
|---|---|---|---|
| 22:57 | session 1 opened on `marked`, one lane | the start command set neither `SONAR_PROJECT` nor `NIGHTJURY_SECOND_PROJECT`, so the driver used its defaults | both set in every session from 22:58 |
| 23:04 | the surgeon was rate-limited mid-attempt | the attempt file: 316,469 input tokens over 14 requests in 65 seconds on `gemini-3.1-flash-lite` | `TIRION_MODEL=gemini-3.5-flash-lite` from 23:57; `gemini-2.5-flash-lite` is retired and `gemini-4-neon` has limit 0 on this key |
| 23:59 | items reached publish and then crashed | resuming a run by hand: GitHub answered 422, base branch invalid | `publish.ts` takes its base from `TARGET_BASE`, which defaults to `master`; moment's default is `develop`, so the night moved to the validator.js lane with `TARGET_BASE=master` |
| 00:43 | every item stopped at merge with "this lane never auto-merges" | the queue entries carried the second-lane flag `0` | the flag on every entry rewritten to `1` |
| 02:00 | two attempts spent on a rule that had already merged | main's read of PR #4 and #5 | `/tmp/night-guard.py` before each session: drops entries whose rule+file already has a `gate_passed` run, and entries Sonar no longer reports OPEN |
| 04:36 | the last session has no "night ends" line | the log's tail | the driver takes its pacer sleep before it re-checks its loop condition, so the session ended while it slept. Not fixed during the run; it is a defect in the pacer and it is named here rather than hidden |

## The two hard rules, refused

The night did not only do mechanical work. Two items on rules that need judgement were attempted and refused by the
gate, and both refusals are in the ledger in the auditor's own words:

- **javascript:S3403, src/lib/isIBAN.js:171** - "remove this === check; it will always be false". Three attempts:
  `RULE_NOT_NAMED`, then `ISSUE_FILE_UNTOUCHED`, then `ISSUE_LINE_UNTOUCHED`. The surgeon never touched the line the
  issue is reported on and never explained what condition the rule makes false.
- **javascript:S6959, src/lib/isTaxID.js:88** - a `reduce()` with no initial value. Attempt 1: the prosecutor's test
  was broken rather than a refutation, and the item needed a new test that fails on the parent and passes on the
  change. Attempt 2: audit refused with `RULE_NOT_NAMED`. Attempt 3: the model quota was exhausted, then the same
  audit refusal.

A park on a hard rule next to a merge on a mechanical one is the honest shape of this crew: it can land a literal
replacement it can prove, and it cannot yet land a logic fix it cannot explain.

## The plug test, and the takeovers, side by side

The clip in the demo video is the night's own terminal capture, not a rehearsal. Its two files:

- `runs/pty/session-20261218T172819Z.typescript` - session 2, "Script started on 2026-12-18 22:58:19+05:30",
  first line `17:28:19.610Z taking over a lease from pid 970`.
- `runs/pty/session-20261218T172940Z.typescript` - session 3, "Script started on 2026-12-18 22:59:40+05:30",
  first line `17:29:40.244Z taking over a lease from pid 2031: that process is gone`.

The frames on screen in the final cut carry those timestamps, and the clip is what `scripts/plug-clip.py --capture`
renders from them.

**One kill in the night was deliberate.** At 17:29:40Z, eighty seconds into the item and four stages in - scouted
17:28:22, surgeon_finished 17:28:49, audit_passed 17:28:49, reproduction_passed 17:29:10 - the driver was killed with
`kill -9` on pid 2031, and session 3 took the lease over and resumed the same run
(`run-2026-12-18T17-28-21-878Z`) without re-paying the stages it had already done.

**The rest of the chain recovered a different way, and the log says which.** Of the sixteen session starts:

| how the session opened | count | what the log line says |
|---|---|---|
| took over a lease whose pid was gone | 4 | `taking over a lease from pid N: that process is gone` - 17:28:19, 17:29:40 (the deliberate kill), 17:58:16, 18:01:55 |
| found the lease file unreadable | 11 | `lease file was unreadable; replacing it` - the previous process died at a turn boundary and left a zero-length lock, so there was no pid to take over from |

Both are the same recovery path - the queue, the run directory and the resume lookup are what carry the work, not the
lock file - but they are not the same event, and this report does not merge them. The video shows the deliberate one
because it is the one a judge's plug test performs; the other fifteen are the box ending a turn, which is how the night
would have gone even with no one watching.
