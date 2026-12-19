# Morning report

Generated 2026-12-19T17:18:49.510Z from 6 run directories and 45 night-log lines
since 2026-12-19T10:30:00.000Z. Every number here comes from a record in `runs/`; a closure is counted only when the
verify stage recorded that SonarQube answered CLOSED for the issue on an analysis containing the merge.

Sessions: the night is a chain of ~30-minute driver sessions, because this box does not keep a process alive
between turns. Each session takes over the lease, refills from the persisted queue and resumes the item that was in
flight. Count the "night starts: session N" lines in the log below to see how many there were; a session that
started and immediately stopped is a gap, and this report does not hide one.

## The window

First session line to the last item's end: **6h02m** (9 sessions). Each line below is a session's own
"night starts" entry; the trigger is what started it, so a reader can tell an automated start from a hand one.

```
  2026-12-19T10:36:49.009Z  wake:wakeschedule-01MA6VMWPKTB3YN3SCR3VTP5KN
  2026-12-19T11:16:36.442Z  wake:wakeschedule-01MA6VMXKNTE9BASTMBW64M6HB
  2026-12-19T12:02:39.597Z  wake:wakeschedule-01MA6VMYBCYNKHMDE1SBRXNA7H
  2026-12-19T12:46:28.381Z  wake:wakeschedule-01MA6VMZ3GT19S2VZBQW1KV5D9
  2026-12-19T13:36:31.967Z  wake:wakeschedule-01MA6VMZX3GYAPSW0PVRM24ZRZ
  2026-12-19T14:22:54.853Z  wake:wakeschedule-01MA6VN0GW8M44G8TM213WWA0E
  2026-12-19T15:08:27.145Z  wake:wakeschedule-01MA6VN19REEV682M2Y3B1SAGJ
  2026-12-19T15:50:25.277Z  wake:wakeschedule-01MA6VN22089NV7GC6M2PPQKB1
  2026-12-19T16:34:26.439Z  wake:wakeschedule-01MA6VN2V15RY6TGZAGBQJKY3X
```

## What the night did

| measure                                     | value   |
|---------------------------------------------|---------|
| items started (counted from the log)        | 9       |
| run directories written                     | 6       |
| found already closed before the run started | 3       |
| merged pull requests                        | 3       |
| runs whose merge was verified closed        | 3       |
| parked with a reason                        | 3       |
| promoted but the issue stayed open          | 0       |
| runs that died before their first stage     | 0       |
| Tirion cost                                 | $0.3044 |

## Closed issues

One merge can close more than one issue - moment's S6861 closed three, because three sat on the same line - so this
table counts runs whose merge SonarQube confirmed, not issues.

| issue                | rule             | file                    | merge    |
|----------------------|------------------|-------------------------|----------|
| AaKDyIYfEaoLVsoSICMF | javascript:S7773 | src/lib/isTaxID.js      | 6810aafa |
| AaKDyIWFEaoLVsoSICLI | javascript:S7773 | src/lib/isVAT.js        | e77568f2 |
| AaKDyIWxEaoLVsoSICLM | javascript:S7773 | src/lib/isLuhnNumber.js | 98a6dbfb |

## Why the rest were refused

| reason                             | items |
|------------------------------------|-------|
| sonarqube-gate: gate status: ERROR | 2     |
| prosecution: verdict: inconclusive | 1     |

## The night's own timeline, last 40 lines

```
2026-12-19T11:16:36.438Z lease file was unreadable; replacing it
2026-12-19T11:16:36.442Z night starts: session 2, budget 26m, max 1 items, 1 already done, trigger wake:wakeschedule-01MA6VMXKNTE9BASTMBW64M6HB - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-19T11:16:36.444Z item AaKDyIYfEaoLVsoSICMG starts on vanshwadhwa24_validator.js
2026-12-19T11:16:38.961Z item AaKDyIYfEaoLVsoSICMG already_closed issue CLOSED (run-2026-12-19T11-16-37-752Z)
2026-12-19T11:16:43.962Z night ends: 1 items this session, 2 total, 2 issues closed; stopped by item cap reached (1)
2026-12-19T12:02:39.592Z lease file was unreadable; replacing it
2026-12-19T12:02:39.597Z night starts: session 3, budget 26m, max 1 items, 2 already done, trigger wake:wakeschedule-01MA6VMYBCYNKHMDE1SBRXNA7H - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-19T12:02:39.598Z item AaKDyIYfEaoLVsoSICLi starts on vanshwadhwa24_validator.js
2026-12-19T12:09:57.115Z item AaKDyIYfEaoLVsoSICLi parked (run-2026-12-19T12-02-40-819Z)
2026-12-19T12:10:02.117Z night ends: 1 items this session, 3 total, 2 issues closed; stopped by item cap reached (1)
2026-12-19T12:46:28.360Z lease file was unreadable; replacing it
2026-12-19T12:46:28.381Z night starts: session 4, budget 26m, max 1 items, 3 already done, trigger wake:wakeschedule-01MA6VMZ3GT19S2VZBQW1KV5D9 - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-19T12:46:28.382Z item AaKDyIYfEaoLVsoSICMZ starts on vanshwadhwa24_validator.js
2026-12-19T12:52:42.344Z item AaKDyIYfEaoLVsoSICMZ parked (run-2026-12-19T12-46-29-808Z)
2026-12-19T12:52:47.345Z night ends: 1 items this session, 4 total, 2 issues closed; stopped by item cap reached (1)
2026-12-19T13:36:31.962Z lease file was unreadable; replacing it
2026-12-19T13:36:31.967Z night starts: session 5, budget 26m, max 1 items, 4 already done, trigger wake:wakeschedule-01MA6VMZX3GYAPSW0PVRM24ZRZ - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-19T13:36:31.969Z item AaKDyIYfEaoLVsoSICLo starts on vanshwadhwa24_validator.js
2026-12-19T13:43:08.034Z item AaKDyIYfEaoLVsoSICLo parked (run-2026-12-19T13-36-33-163Z)
2026-12-19T13:43:13.035Z night ends: 1 items this session, 5 total, 2 issues closed; stopped by item cap reached (1)
2026-12-19T14:22:54.848Z lease file was unreadable; replacing it
2026-12-19T14:22:54.853Z night starts: session 6, budget 26m, max 1 items, 5 already done, trigger wake:wakeschedule-01MA6VN0GW8M44G8TM213WWA0E - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-19T14:22:54.855Z item AaKDyIWFEaoLVsoSICLI starts on vanshwadhwa24_validator.js
2026-12-19T14:25:44.997Z item AaKDyIWFEaoLVsoSICLI promoted issue CLOSED (run-2026-12-19T14-22-56-156Z)
2026-12-19T14:25:49.999Z night ends: 1 items this session, 6 total, 3 issues closed; stopped by item cap reached (1)
2026-12-19T15:08:27.137Z lease file was unreadable; replacing it
2026-12-19T15:08:27.145Z night starts: session 7, budget 26m, max 1 items, 6 already done, trigger wake:wakeschedule-01MA6VN19REEV682M2Y3B1SAGJ - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-19T15:08:27.147Z item AaKDyIWFEaoLVsoSICLJ starts on vanshwadhwa24_validator.js
2026-12-19T15:08:29.665Z item AaKDyIWFEaoLVsoSICLJ already_closed issue CLOSED (run-2026-12-19T15-08-28-339Z)
2026-12-19T15:08:34.667Z night ends: 1 items this session, 7 total, 4 issues closed; stopped by item cap reached (1)
2026-12-19T15:50:25.272Z lease file was unreadable; replacing it
2026-12-19T15:50:25.277Z night starts: session 8, budget 26m, max 1 items, 7 already done, trigger wake:wakeschedule-01MA6VN22089NV7GC6M2PPQKB1 - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-19T15:50:25.279Z item AaKDyIWFEaoLVsoSICLK starts on vanshwadhwa24_validator.js
2026-12-19T15:50:27.858Z item AaKDyIWFEaoLVsoSICLK already_closed issue CLOSED (run-2026-12-19T15-50-26-468Z)
2026-12-19T15:50:32.859Z night ends: 1 items this session, 8 total, 5 issues closed; stopped by item cap reached (1)
2026-12-19T16:34:26.429Z lease file was unreadable; replacing it
2026-12-19T16:34:26.439Z night starts: session 9, budget 26m, max 1 items, 8 already done, trigger wake:wakeschedule-01MA6VN2V15RY6TGZAGBQJKY3X - a session resumes from the lease and the queue; this box does not keep a process alive across turns
2026-12-19T16:34:26.441Z item AaKDyIWxEaoLVsoSICLM starts on vanshwadhwa24_validator.js
2026-12-19T16:39:41.060Z item AaKDyIWxEaoLVsoSICLM promoted issue CLOSED (run-2026-12-19T16-34-27-749Z)
2026-12-19T16:39:46.062Z night ends: 1 items this session, 9 total, 6 issues closed; stopped by item cap reached (1)
```
