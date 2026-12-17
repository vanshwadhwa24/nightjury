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

## Start

```bash
cd ~/nightjury
export PATH="$HOME/.local/bin:$HOME/.npm-global/bin:$PATH"
export TIRION_BUILD_PROVIDER_PROFILE=google
export GEMINI_API_KEY="$(cat ~/.nightjury/gemini.key)"
export TARGET_URL=https://github.com/vanshwadhwa24/moment.git TARGET_DIR=/tmp/nightjury-moment \
       SONAR_PROJECT=vanshwadhwa24_moment TARGET_BASE=develop
export NIGHTJURY_SECOND_PROJECT=vanshwadhwa24_validator.js \
       NIGHTJURY_SECOND_DIR=/tmp/nightjury-validator \
       NIGHTJURY_SECOND_URL=https://github.com/vanshwadhwa24/validator.js.git
export MAX_ATTEMPTS=2 MODEL_DAILY_CAP=420 GATE_DEADLINE_MS=300000
setsid nohup npm run night:loop -- --minutes 360 --max-items 60 --pace-seconds 20 \
  > /tmp/night-driver.log 2>&1 < /dev/null &
```

`setsid` matters: the driver must survive the shell that started it. `runs/night-shift.log` is the record a judge
reads; `/tmp/night-driver.log` is the same thing on stdout.

## Checkpoints

| When | What to read | What would make you act |
|---|---|---|
| +30 min | `tail -40 runs/night-shift.log` | no item started, or the same item retrying in a loop |
| +2 h | `grep -c "starts on" runs/night-shift.log`, the queue line | fewer than 8 items done, or a queue that is empty and not refilling |
| +4 h | closures: `node scripts/morning-report.mjs --since <start>` | zero closures by hour four |
| +5 h 45 | confirm the log spans >= 6 h and the driver stopped by itself | a stop reason other than the time budget |

Never kill it to "restart clean" after the first hour: the lease, the queue and the resume lookup all exist so that
a restart continues rather than repeats, and a restart costs one in-flight item.

## Morning

```bash
node scripts/morning-report.mjs --since '<start ISO>' --out runs/MORNING_REPORT.md
python3 scripts/demo-video.py            # re-renders the video from the night's records
```

Then update `WINNING_CHECKLIST.md` rows 10 and 13 from the report, not from memory, and paste the report's first
table into the submission.
