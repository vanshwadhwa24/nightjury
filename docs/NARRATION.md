# Narration, written to the frames that exist

The cut is 2:17 and its cards do not move for the narration: the words below are written to the timing, not the other
way round. Read at a calm pace, about two and a half words a second, and the read lands on the cuts.

The silent cut stays as it is. This is a second version with sound, and the captions remain on screen in both.

| in | out | words | line |
|---|---|---|---|
| 0:00 | 0:12 | 27 | An autonomous night shift that only ships code it can prove. Everything you are about to see came out of a run, and every claim has a file behind it. |
| 0:12 | 0:25 | 31 | An agent that works overnight is easy. One whose work you can believe at eight in the morning is not. So the crew's own word counts for nothing: every change is a claim, and a claim has to survive four things. |
| 0:25 | 0:40 | 35 | Here is one item, end to end. A real SonarQube finding in moment's date handling. The scout picks it, the surgeon writes the fix, the auditor checks the diff against the rule, a reproduction has to fail before the change and pass after it, and a prosecutor tries to break it. |
| 0:40 | 0:53 | 31 | And the authority is not the agent's. SonarQube closed that issue, on an analysis containing the merge, after three thousand nine hundred and forty-four tests went green. The crew does not get to say it worked. |
| 0:53 | 1:06 | 30 | By the end of the eighteenth, twenty-three issues across four forks, every one closed by a merged pull request and read back from the API. Nothing silenced: zero won't-fix, zero false-positive, no exclusion anywhere. |
| 1:06 | 1:20 | 32 | This is what refusal looks like. A finding that could only be fixed by weakening a test was refused, twice, and never shipped. The crew refuses itself more than it ships, and every refusal is in the ledger in the auditor's own words. |
| 1:20 | 1:23 | 8 | Now pull the plug. |
| 1:23 | 1:33 | 0 | (the clip speaks for itself: a process killed mid-item, and the next session taking over its lease) |
| 1:33 | 1:45 | 29 | The nine roles are not a script. They run on Omega's durable graph, so a session can die anywhere and resume from the stage it reached, without paying for the work twice. |
| 1:45 | 1:59 | 33 | Then the night itself. Six hours and four minutes across sixteen sessions. Seventeen items started, four merged, four parked with reasons, and two hard rules refused: a control-flow defect and a reduce with no initial value. |
| 1:59 | 2:17 | 40 | All of it is in the repository: a hundred and thirty-seven ledgers, hash-chained, refusals as loud as promotions, and a morning report generated from them rather than written about them. That is the whole idea. Do not trust the crew. Check the record. |

## Recording it

One continuous take, in order, with a short breath at each cut. If a line runs long, the pause at the next cut absorbs
it; do not speed up. If the take is a second or two long overall, it can be nudged against the video without touching a
frame.

## Muxing it

The silent cut stays at `nightjury-demo.mp4`. The narrated version is built from the same frames plus the audio, so the
two can never drift apart in content:

```bash
ffmpeg -y -i nightjury-demo.mp4 -i narration.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 128k -shortest \
  nightjury-demo-narrated.mp4
```
