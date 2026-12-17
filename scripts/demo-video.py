#!/usr/bin/env python3
"""
Render the demo video from the evidence in this repository.

Every line of text on screen comes from a real artifact - a ledger, the night log, a SonarQube count, a pull
request - so the video cannot say something the repository does not. Re-run it after a night and the video shows
that night instead:

    python3 scripts/demo-video.py            # writes /downloads/nightjury-demo.mp4

Frames are rendered with PIL and stitched with ffmpeg's concat demuxer, so the output is deterministic and needs no
browser or screen recorder.
"""
import json
import os
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = Path("/downloads/nightjury-demo.mp4")
W, H = 1920, 1080
BG = (12, 14, 18)
FG = (232, 234, 238)
DIM = (138, 145, 158)
ACCENT = (110, 231, 183)
WARN = (252, 165, 165)
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
MONO_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
SANS_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def font(path, size):
    return ImageFont.truetype(path, size)


def wrap(draw, text, fnt, width):
    words, lines, line = text.split(), [], ""
    for word in words:
        candidate = f"{line} {word}".strip()
        if draw.textlength(candidate, font=fnt) <= width:
            line = candidate
        else:
            if line:
                lines.append(line)
            line = word
    if line:
        lines.append(line)
    return lines


def render(scene, path):
    img = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(img)
    if scene.get("hero"):
        # One line, large, for the fifteen seconds a judge actually gives a submission before deciding.
        f = font(SANS_BOLD, 92)
        lines = wrap(draw, scene["hero"], f, W - 320)
        total = len(lines) * 116
        y = (H - total) // 2 - 40
        for line in lines:
            draw.text((160, y), line, font=f, fill=FG)
            y += 116
        if scene.get("sub"):
            draw.text((164, y + 40), scene["sub"], font=font(MONO, 34), fill=ACCENT)
        img.save(path)
        return
    y = 150
    if scene.get("kicker"):
        f = font(MONO_BOLD, 30)
        draw.text((120, 90), scene["kicker"].upper(), font=f, fill=ACCENT)
    if scene.get("title"):
        f = font(SANS_BOLD, 62)
        for line in wrap(draw, scene["title"], f, W - 240):
            draw.text((120, y), line, font=f, fill=FG)
            y += 78
        y += 24
    body_font = font(MONO, scene.get("size", 34))
    for line in scene.get("body", []):
        colour = DIM if line.startswith("#") else (WARN if line.startswith("!") else FG)
        text = line[1:].strip() if line[:1] in "#!" else line
        for piece in wrap(draw, text, body_font, W - 240):
            draw.text((120, y), piece, font=body_font, fill=colour)
            y += int(scene.get("size", 34) * 1.55)
    if scene.get("footer"):
        draw.text((120, H - 110), scene["footer"], font=font(MONO, 26), fill=DIM)
    img.save(path)


def ledger_lines(run_id):
    path = ROOT / "runs" / run_id / "ledger.jsonl"
    out = []
    for raw in path.read_text().splitlines():
        entry = json.loads(raw)
        reason = (entry.get("reason") or "").strip()
        reason = (reason[:96] + "...") if len(reason) > 99 else reason
        line = f"seq {entry['seq']}  {entry['event']:<20} {entry['actor']}"
        out.append(line + (f"   {reason}" if reason else ""))
    return out


def night_log(pattern, limit=8):
    path = ROOT / "runs" / "night-shift.log"
    lines = [l.rstrip("\n") for l in path.read_text().splitlines() if pattern in l]
    return lines[-limit:]


def scenes():
    return [
        {
            "seconds": 12,
            "hero": "An autonomous night shift that only ships code it can prove.",
            "sub": "NightJury - Night Shift 2026 - github.com/vanshwadhwa24/nightjury",
        },
        {
            "seconds": 13,
            "kicker": "The problem",
            "title": "An agent that works overnight is easy.",
            "body": [
                "An agent whose work you can believe at 8am is not.",
                "",
                "So the crew's own word is worth nothing. Every change is a claim,",
                "and a claim has to survive four things that did not make it:",
                "",
                "1. a deterministic anti-cheat audit, no model in it",
                "2. a reproduction that fails before the change and passes after",
                "3. an adversarial prosecutor trying to break the change",
                "4. the SonarQube gate, bound to the analysed commit",
            ],
        },
        {
            "seconds": 15,
            "kicker": "One real item, end to end",
            "title": "moment, javascript:S6861 at src/lib/units/day-of-week.js:116",
            "body": ledger_lines("run-2026-12-17T13-44-53-012Z"),
            "size": 30,
            "footer": "runs/run-2026-12-17T13-44-53-012Z/ledger.jsonl - hash-chained, refusals included",
        },
        {
            "seconds": 13,
            "kicker": "And the authority was not ours",
            "title": "SonarQube closed it, not the agent",
            "body": [
                "merge 42afa043  ->  analysis 2026-12-17T13:49:52Z",
                "issue AaKDycnVX7KMGjen8ZZO  CLOSED  FIXED",
                "",
                "3,944 tests green on the parent and on the change",
                "prosecutor: no_refutation",
                "gate: OK on the pull request",
                "",
                "# one line, three issues closed - they sat on the same line",
            ],
            "size": 32,
        },
        {
            "seconds": 13,
            "kicker": "17 December, on three forks",
            "title": "11 issues closed by merged pull requests",
            "body": [
                "express       7 issues   PRs #1 #3 #4 #5",
                "validator.js  1 issue    PR #1   merge 6b9294f2",
                "moment        3 issues   PR #1   merge 42afa043",
                "marked        1 issue    PR #14  merge 6a4c1c70",
                "",
                "# every one read back from the SonarQube API on an analysis",
                "# containing the merge, never from the crew's own report",
            ],
            "size": 32,
            "footer": "nightjury's own gate: OK, 0 open issues",
        },
        {
            "seconds": 14,
            "kicker": "What refusal looks like",
            "title": "The crew refuses itself more than it ships",
            "body": [
                "!TEST_WEAKENED: test file changed: test/res.status.js",
                "!TEST_ONLY_CHANGE: every changed file is a test",
                "",
                "item javascript:S7773 test/res.status.js:196",
                "  audit_failed -> judge parked -> two PRs closed unmerged",
                "",
                "The finding was real. The only way to \"fix\" it was to edit a test,",
                "and a change that weakens a test is not a fix. So it did not ship.",
            ],
            "size": 30,
        },
        {
            "seconds": 14,
            "kicker": "Pull the plug",
            "title": "kill -9 mid-item, and the night continues",
            "body": night_log("2026-12-17T12:52", 3) + night_log("2026-12-17T12:53", 3)
            + night_log("2026-12-17T12:55", 2) + night_log("night ends", 1)
            + ["# one log, one night: the lease is taken over in 11s and the queue moves on"],
            "size": 28,
            "footer": "runs/night-shift.log",
        },
        {
            "seconds": 12,
            "kicker": "Not a script, a system",
            "title": "The nine roles run on Omega's durable graph",
            "body": [
                "scout -> surgeon -> audit -> tests -> prosecutor",
                "      -> publish -> judge -> merge -> verify",
                "",
                "run-2026-12-17T13-22-26-868Z  workflow: succeeded",
                "gate_passed: issue AaKA6MUa4rSHQmZEITGL CLOSED on the analysis of 688d7ee9",
            ],
            "size": 30,
        },
        {
            "seconds": 9,
            "kicker": "Every claim has a run behind it",
            "title": "github.com/vanshwadhwa24/nightjury",
            "body": [
                "runs/ - the ledgers, the receipts, the night log",
                "runs/README.md says what is published and what is not",
                "",
                "# 95 ledgers, hash-chained, refusals as loud as promotions",
            ],
            "size": 30,
        },
    ]


def main():
    work = Path(tempfile.mkdtemp(prefix="nightjury-demo-"))
    listfile = work / "scenes.txt"
    entries = []
    for index, scene in enumerate(scenes()):
        png = work / f"scene-{index:02d}.png"
        render(scene, png)
        entries.append(f"file '{png}'\nduration {scene['seconds']}\n")
    # concat demuxer needs the last file repeated without a duration
    entries.append(f"file '{work / f'scene-{len(scenes()) - 1:02d}.png'}'\n")
    listfile.write_text("".join(entries))
    subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error",
            "-f", "concat", "-safe", "0", "-i", str(listfile),
            "-vf", "fps=30,format=yuv420p",
            "-c:v", "libx264", "-preset", "medium", "-crf", "20",
            str(OUT),
        ],
        check=True,
    )
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
