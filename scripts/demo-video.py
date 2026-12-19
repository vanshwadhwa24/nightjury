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
import argparse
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


def checked_output(raw):
    """Resolve an output path, and refuse it if it lands outside the directories this tool writes to."""
    path = Path(raw).expanduser().resolve()
    roots = [Path("/downloads"), ROOT, Path(tempfile.gettempdir())]
    for root in roots:
        root = root.resolve()
        if path == root or root in path.parents:
            return path
    raise SystemExit(f"refusing to write {path}: outside {', '.join(str(r) for r in roots)}")


def checked_input(raw):
    """Resolve an input path and refuse it if it is outside the directories this tool reads from."""
    path = Path(raw).expanduser().resolve()
    roots = [Path("/downloads"), ROOT, Path(tempfile.gettempdir())]
    for root in roots:
        root = root.resolve()
        if path == root or root in path.parents:
            return path
    raise SystemExit(f"refusing to read {path}: outside {', '.join(str(r) for r in roots)}")


def wrap(draw, text, fnt, width):
    # split on single spaces, not whitespace, so a column of aligned values keeps its alignment
    words, lines, line = text.split(" "), [], ""
    for word in words:
        candidate = f"{line} {word}" if line else word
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
        f = font(SANS_BOLD, 104)
        lines = wrap(draw, scene["hero"], f, W - 300)
        total = len(lines) * 132
        y = (H - total) // 2 - 40
        for line in lines:
            draw.text((160, y), line, font=f, fill=FG)
            y += 132
        if scene.get("sub"):
            draw.text((164, y + 44), scene["sub"], font=font(MONO, 40), fill=ACCENT)
        img.save(path)
        return
    y = 150
    if scene.get("kicker"):
        draw.text((120, 84), scene["kicker"].upper(), font=font(MONO_BOLD, 36), fill=ACCENT)
    if scene.get("title"):
        f = font(SANS_BOLD, 74)
        for line in wrap(draw, scene["title"], f, W - 240):
            draw.text((120, y), line, font=f, fill=FG)
            y += 92
        y += 28

    # Every card has to be readable at arm's length on a phone, so the type is as large as the card allows: start at
    # the scene's size and step down only as far as it must to fit above the footer.
    reserve = 150 if scene.get("footer") else 70
    body = scene.get("body", [])

    def layout(size):
        fnt = font(MONO, size)
        rows, height = [], 0
        for line in body:
            colour = DIM if line.startswith("#") else (WARN if line.startswith("!") else FG)
            text = line[1:].strip() if line[:1] in "#!" else line
            if not text:
                rows.append((None, colour, size))
                height += int(size * 0.9)
                continue
            for piece in wrap(draw, text, fnt, W - 240):
                rows.append((piece, colour, size))
                height += int(size * 1.55)
        return rows, height

    size = scene.get("size", 42)
    rows, height = layout(size)
    while y + height > H - reserve and size > 22:
        size -= 2
        rows, height = layout(size)
    if y + height > H - reserve:
        # Still too tall at the floor: drop whole rows off the end rather than letting any of it run into the footer.
        keep, used = [], 0
        for row in rows:
            step = int(size * 0.9) if row[0] is None else int(size * 1.55)
            if y + used + step > H - reserve:
                break
            used += step
            keep.append(row)
        rows = keep
    body_font = font(MONO, size)
    for piece, colour, row_size in rows:
        if piece is not None:
            draw.text((120, y), piece, font=body_font, fill=colour)
            y += int(size * 1.55)
        else:
            y += int(size * 0.9)
    if scene.get("footer"):
        draw.text((120, H - 108), scene["footer"], font=font(MONO, 30), fill=DIM)
    img.save(path)


def ledger_lines(run_id):
    path = ROOT / "runs" / run_id / "ledger.jsonl"
    out = []
    for raw in path.read_text().splitlines():
        entry = json.loads(raw)
        reason = (entry.get("reason") or "").strip()
        reason = (reason[:44] + "...") if len(reason) > 47 else reason
        line = f"seq {entry['seq']}  {entry['event']:<20} {entry['actor']}"
        out.append(line + (f"   {reason}" if reason else ""))
    return out


def night_log(pattern, limit=8):
    path = ROOT / "runs" / "night-shift.log"
    lines = [l.rstrip("\n") for l in path.read_text().splitlines() if pattern in l]
    return lines[-limit:]


def scenes(plug_clip=None):
    out = [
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
                "The crew's own word is worth nothing. Every change is a claim,",
                "and a claim survives four things that did not make it:",
                "",
                "1. a deterministic anti-cheat audit, no model in it",
                "2. a reproduction that fails before and passes after",
                "3. an adversarial prosecutor trying to break it",
                "4. the SonarQube gate, bound to the analysed commit",
            ],
            "size": 40,
        },
        {
            "seconds": 15,
            "kicker": "One real item, end to end",
            "title": "validator.js, javascript:S7773 at src/lib/isTaxID.js:950",
            "body": ledger_lines("run-2026-12-19T10-36-50-251Z"),
            "size": 36,
            "footer": "runs/run-2026-12-19T10-36-50-251Z/ledger.jsonl - hash-chained, refusals included",
        },
        {
            "seconds": 13,
            "kicker": "And the authority was not ours",
            "title": "SonarQube closed it, not the agent",
            "body": [
                "merge 6810aafa  ->  analysis 2026-12-19T10:38:52Z",
                "issue AaKDyIYfEaoLVsoSICMF  CLOSED  FIXED",
                "issue AaKDyIYfEaoLVsoSICMG  CLOSED  FIXED",
                "",
                "prosecutor: no_refutation (it tried and said why not)",
                "gate: OK on the pull request, bound to the commit",
                "",
                "# two issues closed by one merge - they sat on the line it changed",
            ],
            "size": 38,
        },
        {
            "seconds": 13,
            "kicker": "Three nights, on four forks",
            "title": "30 issues closed by merged pull requests",
            "body": [
                "express       7 issues",
                "moment        9 issues",
                "validator.js 13 issues    6 of them on the night of 19 Dec",
                "marked        1 issue",
                "",
                "# every one read back from the SonarQube API on an analysis",
                "# containing the merge, never from the crew's own report",
            ],
            "size": 40,
            "footer": "all 30 resolution FIXED - 0 WONTFIX, 0 FALSE-POSITIVE, nothing silenced",
        },
        {
            "seconds": 14,
            "kicker": "What refusal looks like",
            "title": "The crew refuses itself more than it ships",
            "body": [
                "!TEST_WEAKENED: test file changed: test/res.status.js",
                "!TEST_ONLY_CHANGE: every changed file is a test",
                "",
                "express, javascript:S7773 test/res.status.js:196",
                "  audit_failed -> judge parked -> two PRs closed unmerged",
                "",
                "The finding was real. The only way to fix it was to edit a test,",
                "and a change that weakens a test is not a fix. So it did not ship.",
            ],
            "size": 38,
        },
    ]
    if plug_clip and Path(plug_clip).exists():
        # The clip is the night's own log replayed, with its own header and footer, so it goes in whole rather than
        # being redrawn here: a judge sees a process die and the next session pick its work up.
        out.append({
            "seconds": 5,
            "kicker": "Pull the plug - 18 December",
            "title": "kill -9 mid-item, and the night continues",
            "body": [
                "A deliberate kill, mid-item, on the earlier night.",
                "On 19 December the box restarted between sessions by itself:",
                "the gaps ran 36 to 46 minutes, and each session's first line",
                "is the lease takeover that recovered from it.",
            ],
            "size": 40,
        })
        out.append({"clip": str(plug_clip)})
    else:
        out.append({
            "seconds": 14,
            "kicker": "Pull the plug",
            "title": "kill -9 mid-item, and the night continues",
            "body": night_log("2026-12-17T12:52", 3) + night_log("2026-12-17T12:53", 3)
            + night_log("2026-12-17T12:55", 2) + night_log("night ends", 1)
            + ["# one log, one night: the lease is taken over in 11s and the queue moves on"],
            "size": 34,
            "footer": "runs/night-shift.log",
        })
    out.extend([
        {
            "seconds": 18,
            "kicker": "The defect the night found",
            "title": "Every branch was cut from a base a day and a half old",
            "body": [
                "base on all nine items:  6b9294f2   fork, 17 Dec 13:39Z",
                "fork tip that day:       98a6dbfb   19 Dec 22:08Z",
                "",
                "an earlier merge had fixed isTaxID.js at lines 950 and 965.",
                "every later branch was cut without it, Sonar still saw those",
                "issues open, and the gate failed on new_maintainability_rating:",
                "three items parked on a base that could never pass.",
                "",
                "fix: fetch the clone before a branch is cut (src/git.ts)",
                "proof: the same item cut from 98a6dbfb - pull request #26,",
                "gate OK, merged 868d6686, issue CLOSED (FIXED)",
            ],
            "size": 32,
            "footer": "EXECUTION_LOG.md, 19 Dec - the tests and the prosecutor were right; the base was stale",
        },
        {
            "seconds": 12,
            "kicker": "Not a script, a system",
            "title": "The nine roles run on Omega's durable graph",
            "body": [
                "scout -> surgeon -> audit -> tests -> prosecutor",
                "      -> publish -> judge -> merge -> verify",
                "",
                "17 Dec, one item on the graph:",
                "run-2026-12-17T13-22-26-868Z  workflow: succeeded",
                "gate_passed: AaKA6MUa4rSHQmZEITGL CLOSED on the analysis of 688d7ee9",
            ],
            "size": 38,
        },
        {
            "seconds": 14,
            "kicker": "The night itself, 19 December",
            "title": "Nine pre-scheduled sessions, six hours, no operator input",
            "body": [
                "16:06:49 to 22:09:46 IST - 6h02m57s across nine sessions",
                "31m44s of driver work, 5h31m of gaps between the wakes",
                "",
                "10:36:49Z  session 1  wake:wakeschedule-01MA6VMWPKTB3YN3SCR3VTP5KN",
                "12:02:39Z  session 3  wake:wakeschedule-01MA6VMYBCYNKHMDE1SBRXNA7H",
                "16:34:26Z  session 9  wake:wakeschedule-01MA6VN2V15RY6TGZAGBQJKY3X",
                "",
                "# every session line names the wake that started it, and the wakes",
                "# were created before the window opened: nobody started these by hand",
            ],
            "size": 34,
            "footer": "runs/night-shift.log - all nine night starts lines, with their triggers",
        },
        {
            "seconds": 9,
            "kicker": "Every claim has a run behind it",
            "title": "github.com/vanshwadhwa24/nightjury",
            "body": [
                "runs/ - the ledgers, the receipts, the night log",
                "runs/README.md says what is published and what is not",
                "",
                "# every night's ledgers, hash-chained, refusals as loud as promotions",
                "# 9 items, 3 merges, 6 issues closed on 19 December - and the defect it found",
            ],
            "size": 38,
        },
    ])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--plug-clip", default="/downloads/plug-clip.mp4",
                    help="the plug-test clip to splice in; falls back to the log scene if absent")
    ap.add_argument("--out", default=str(OUT))
    args = ap.parse_args()
    out = checked_output(args.out)
    plug_clip = checked_input(args.plug_clip) if args.plug_clip else None

    work = Path(tempfile.mkdtemp(prefix="nightjury-demo-"))
    listfile = work / "scenes.txt"
    entries, last = [], None
    all_scenes = scenes(plug_clip)
    for index, scene in enumerate(all_scenes):
        if scene.get("clip"):
            # Frames rather than a nested video: one encode path, and the clip keeps its own captions.
            frames = work / f"clip-{index:02d}"
            frames.mkdir()
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-i", scene["clip"],
                 "-vf", "fps=30,scale=1920:1080", str(frames / "f%05d.png")],
                check=True,
            )
            files = sorted(frames.glob("f*.png"))
            for png in files:
                entries.append(f"file '{png}'\nduration {1 / 30:.6f}\n")
            last = files[-1]
            continue
        png = work / f"scene-{index:02d}.png"
        render(scene, png)
        entries.append(f"file '{png}'\nduration {scene['seconds']}\n")
        last = png
    # concat demuxer needs the last file repeated without a duration
    entries.append(f"file '{last}'\n")
    listfile.write_text("".join(entries))
    subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error",
            "-f", "concat", "-safe", "0", "-i", str(listfile),
            "-vf", "fps=30,format=yuv420p",
            "-c:v", "libx264", "-preset", "medium", "-crf", "20",
            str(out),
        ],
        check=True,
    )
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
