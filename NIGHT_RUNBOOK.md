# The night runbook

The six-hour run is the one deliverable that cannot be redone cheaply, so it gets a written procedure rather than
a remembered command. Everything below was measured on 17 Dec; re-measure anything you are about to rely on.

## T-30 minutes

1. **Our own gate.** `curl -s -u "$(cat ~/.nightjury/sonar.token):" \
   'https://sonarcloud.io/api/qualitygates/project_status?projectKey=vanshwadhwa24_nightjury' | jq -r .projectStatus.status`
   must print `OK`. It has gone red twice on changes of ours; do not assume yesterday's green.
2. **Credentials.** Three files in `~/.nightjury`, mode 600: `gh.token` (classic, `public_repo`, 30 days),
   `sonar.token`, `gemini.key`. `ls -l ~/.nightjury` shows 600 on all three.
3. **Clear the queue and the budget.** `state/night-queue.json` persists between runs, so a night started after a
   rehearsal opens on the rehearsal's lanes for its first 40 items. `state/model-budget.json` resets itself at local
   midnight; check it is not carrying a spent day. Both are work files, not evidence: the logs and ledgers are the
   record.
   ```bash
   rm -f state/night-queue.json state/model-budget.json
   ```
4. **A shakedown item on each lane** through the driver, not by hand, so the lane is proven at the version you are
   about to run. One item per lane, `--minutes 20 --max-items 2`.

## Repository freeze, 23:00 IST Friday to the end of the run

The gate has gone red three times on 17 Dec, every time on a change of ours, every time a one-line fix. That is fine
while someone is watching and it is exactly what must not happen at hour five of the night.

**From the moment session 1 starts (2026-12-18 23:00 IST) until the run ends (no earlier than 2026-12-18 23:35 UTC,
05:05 IST on the 19th), nothing is pushed to `vanshwadhwa24/nightjury`.** The driver needs no push to work: its
commits go into worktrees of the target forks, and the night's own artifacts (`runs/`, `state/`) are committed after
the run ends, in one commit, from the log as it stands.

Checks around the freeze:

| when | what | what it proves |
|---|---|---|
| every push, from now to 22:55 Fri | gate status for `vanshwadhwa24_nightjury` is `OK` | no push left the requirement red |
| 22:55 Fri, before session 1 | gate `OK` and `git status` clean, `git log origin/main..HEAD` empty | the frozen tree is the green tree |
| 05:05 Sat, after the run | gate `OK` again before any push | the night did not change it |

If a push before the freeze turns it red, fix it in code and re-read the gate; never by excluding the file, adding
`NOSONAR`, or moving the file out of the analysed tree. Both of today's demo-script findings were fixed that way: the
output path is resolved and refused unless it stays inside `/downloads`, the repo or the temp dir.

## Start

```bash
cd ~/nightjury
export PATH="$HOME/.local/bin:$HOME/.npm-global/bin:$PATH"
export TIRION_BUILD_PROVIDER_PROFILE=google
export GEMINI_API_KEY="$(cat ~/.nightjury/gemini.key)"
export SONAR_PROJECT=vanshwadhwa24_moment TARGET_URL=https://github.com/vanshwadhwa24/moment.git TARGET_DIR=/tmp/nightjury-moment \
       SONAR_PROJECT=vanshwadhwa24_moment TARGET_BASE=develop
export NIGHTJURY_SECOND_PROJECT=vanshwadhwa24_validator.js \
       NIGHTJURY_SECOND_PROJECT=vanshwadhwa24_validator.js NIGHTJURY_SECOND_DIR=/tmp/nightjury-validator \
       NIGHTJURY_SECOND_URL=https://github.com/vanshwadhwa24/validator.js.git
export MAX_ATTEMPTS=2 MODEL_DAILY_CAP=700 GATE_DEADLINE_MS=300000
mkdir -p runs/pty
TS=$(date -u +%Y%m%dT%H%M%SZ)          # a real, unique name per session: a literal N overwrites the last capture
setsid nohup script -f -q -e -c "npm run night:loop -- --minutes 360 --max-items 1 --pace-seconds 800" \
  -O "runs/pty/session-$TS.typescript" --log-timing "runs/pty/session-$TS.timing" \
  > "/tmp/night-driver-$TS.log" 2>&1 < /dev/null &
```

**Both lane variables are load-bearing.** The primary lane comes from `SONAR_PROJECT` and the second from
`NIGHTJURY_SECOND_PROJECT`; `TARGET_URL` and `NIGHTJURY_SECOND_URL` only say where to clone. On 18 Dec the start
command omitted both, so the driver fell back to its defaults, `vanshwadhwa24_marked` and one lane, and spent its first
ninety seconds queuing 31 marked items. It was stopped at 22:58 and restarted with both set; the log carries that false
start and the morning report names it.

`setsid` matters: the driver must survive the shell that started it. `script -f` runs the driver under a pty and
records the terminal session itself into `runs/pty/session-<utc timestamp>.typescript`, one file per session, flushed
as it goes; `-f` is what makes the
capture survive the box killing the turn, which is how every session ends. `runs/night-shift.log` is the record a
judge reads; the pty capture is what the plug clip is rendered from.

**Pacing, and why it is one item per session.** The pacer spaces items inside one driver process, so it cannot bound a
night that is twelve processes: each session restarts the timer and takes its first item at once. What bounds the count
is `--max-items` per session. One item per session, twelve sessions, is about twelve items across the six hours, which
the measured ~50 calls an item can actually fund; the 800-second pace is there for the sessions that run long enough to
take a second item. Eleven items are the target: sessions 1 to 11 take one each. The twelfth session runs
`--minutes 26 --max-items 1` and takes its item only if the budget guard below is satisfied, so the night ends on the
clock with eleven items rather than on the model budget with twelve.

**Budget guard, before any session starts an item.** Read `state/model-budget.json` and count rate-limited attempts
since 23:00. If the remaining count is below 150, or a 429 has appeared in the last two sessions, start nothing: log the
reason, keep the window, and report it. An honest stop with eleven items done is worth more than a session that begins
work it cannot finish.

That is pacing, not padding, and the morning report says so in those words with the item count beside the duration: the
requirement is that the system runs autonomously across the window, and the honest way to meet it on this quota is to
spread the same work across it.

**Budget.** `MODEL_DAILY_CAP=700` with `--minutes 360`: at the measured ~30 calls per item, 420 would stop the driver
after about 14 items, roughly 4.9 hours, and the log would then read "stopped by model budget exhausted" against a
six-hour requirement. 700 puts 23 items at about 466 surgeon and 233 prosecutor calls, inside the 500-per-model
buckets, so the 360-minute clock is the stop condition rather than the budget.

## Checkpoints

| When | What to read | What would make you act |
|---|---|---|
| +30 min | `tail -40 runs/night-shift.log` | no item started, or the same item retrying in a loop |
| +2 h | items done (`grep -c "starts on" runs/night-shift.log`), `jq . state/model-budget.json`, and the per-model proxy: `grep -rl '"rateLimited":true' runs/run-*/\*-attempt-\*.json | wc -l` | fewer than 8 items done, a queue that is empty and not refilling, or any rate-limited attempt: the journals do not record which model served an attempt, so a hot bucket shows up as a 429 in the attempt files, and that is the signal to adjust at the next session boundary rather than let the night die quietly. **If every item so far has parked and nothing has been promoted or closed, stop and change the lane or the item shape**, and report the counts and the ledger reasons rather than letting the night burn out quietly |
| +4 h | closures: `node scripts/morning-report.mjs --since <start>` | zero closures by hour four |
| +5 h 45 | confirm the log spans >= 6 h and the driver stopped by itself | a stop reason other than the time budget |

Never kill it to "restart clean" after the first hour: the lease, the queue and the resume lookup all exist so that
a restart continues rather than repeats, and a restart costs one in-flight item.

## During the night: record the plug clip

The box has no display, so there is no screen to record. What it can do is record the terminal session itself: every
session runs under `script -f`, which captures what the driver's processes actually wrote to their terminal into
`runs/pty/session-N.typescript`, flushed as it is written. `scripts/plug-clip.py --capture` renders a clip from those
captures, and the clip says on screen what it is: "the night's terminal sessions - pty capture, replayed", with the
footer "recorded from the terminal the driver ran in; every line it wrote, nothing added". It is a capture of the
session replayed as frames, not video of a screen, and it is never presented as the latter.

Tested on 18 Dec with a real kill and a real takeover: session 4 killed with `kill -9` mid-item, session 5 took the
lease over, and the capture shows both, including the resume line. Render both sessions' captures for the clip.

So the kill has to actually happen inside a session, and be recorded:

```bash
# inside a session, with the driver working an item:
PID=$(jq -r .pid state/night.lock); kill -9 "$PID"
# the next session takes over the lease; then render the window
set -- $(ls -t runs/pty/*.typescript | head -2 | tac)   # the killed session, then the one that took over
python3 scripts/plug-clip.py --capture "$1" --capture "$2" --keep 6 --seconds 10 --out /downloads/plug-clip.mp4
```

Keep the raw log, the pty captures and the clip. The clip is spliced into the demo video next to the ledger scene, which is the one
thing a judge cannot get from a still frame: a process dying and the next one picking up its work.

## Morning

```bash
node scripts/morning-report.mjs --since '<start ISO>' --out runs/MORNING_REPORT.md
python3 scripts/demo-video.py            # re-renders the video from the night's records
```

Then update `WINNING_CHECKLIST.md` rows 10 and 13 from the report, not from memory, and paste the report's first
table into the submission.
