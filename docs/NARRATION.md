# Narration, written to the frames that exist

This cut is 2:40 and its cards do not move for the narration: the words below are written to the timing, not the
other way round. Read at a calm pace, about two and a half words a second, and the read lands on the cuts.

The silent cut stays as it is. This is a second version with sound, and the captions remain on screen in both.

| in | out | words | line |
|---|---|---|---|
| 0:00 | 0:12 | 27 | An autonomous night shift that only ships code it can prove. Everything you are about to see came out of a run, and every claim has a file behind it. |
| 0:12 | 0:25 | 31 | An agent that works overnight is easy. One whose work you can believe at eight in the morning is not. So the crew's own word counts for nothing: every change is a claim, and a claim has to survive four things. |
| 0:25 | 0:40 | 36 | Here is one item, end to end, from the nineteenth of December. A real SonarQube finding in validator dot j s. The scout picks it, the surgeon writes the fix, the auditor checks the diff, a reproduction has to fail before and pass after, and a prosecutor tries to break it. |
| 0:40 | 0:53 | 30 | And the authority is not the agent's. SonarQube closed that issue on the analysis containing the merge, and it closed a second one on the same line. The crew does not get to say it worked. |
| 0:53 | 1:06 | 32 | Across three nights and four forks, thirty issues closed by merged pull requests. Every one read back from the API, every one resolution fixed: nothing silenced, no won't-fix, no false-positive, no exclusion anywhere. |
| 1:06 | 1:20 | 34 | This is what refusal looks like. A finding whose only fix was to weaken a test was refused, twice, and never shipped. The crew refuses itself more than it ships, and every refusal is in the ledger in the auditor's own words. |
| 1:20 | 1:25 | 8 | Now pull the plug. |
| 1:25 | 1:38 | 0 | (the clip speaks for itself: the session ends, the next one takes over the lease, and its first line names the wake that started it) |
| 1:38 | 1:56 | 43 | The night found a real defect in itself. Every branch was cut from a base a day and a half old, so a fix that had already landed was missing, and the gate refused work that was correct. The fix fetches before it cuts. The same item then passed, merged, and closed its issue. |
| 1:56 | 2:08 | 29 | The nine roles are not a script. They run on Omega's durable graph, so a session can die anywhere and resume from the stage it reached, without paying for the work twice. |
| 2:08 | 2:22 | 34 | Then the night itself: nine pre-scheduled sessions across six hours with no operator input. Every session line names the wake that started it. Thirty-one minutes of work inside six hours, because the gaps are real and the log shows them. |
| 2:22 | 2:40 | 40 | All of it is in the repository: the ledgers, hash-chained, refusals as loud as promotions, and a morning report generated from them rather than written about them. That is the whole idea. Do not trust the crew. Check the record. |

## Recording it

One continuous take, in order, with a short breath at each cut. If a line runs long, the pause at the next cut absorbs
it; do not speed up. If the take is a second or two long overall, it can be nudged against the video without touching a
frame.

The clip at 1:25 has no words: let it run. It is the night's own log replayed, and it is labelled as a replay on
screen.

## Muxing it

The silent cut is `nightjury-demo.mp4`. The narrated version is built from the same frames plus the audio, so the two
can never drift apart in content:

```bash
ffmpeg -y -i nightjury-demo.mp4 -i narration.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 128k -shortest \
  nightjury-demo-narrated.mp4
```
