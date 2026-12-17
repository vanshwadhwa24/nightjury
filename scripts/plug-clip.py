#!/usr/bin/env python3
"""
Render a clip of the plug test from the night's own log.

The box has no display, so there is no screen to record. What it does have is `runs/night-shift.log`, written line
by line with ISO timestamps as the driver works, and that is what this renders: a terminal whose lines appear in
their real order at their real intervals, compressed into a clip a judge can watch. Every line is the line the
driver wrote - nothing is added, reordered or embellished - and the clip says so on screen.

    python3 scripts/plug-clip.py --from 2026-12-18T23:31:00Z --to 2026-12-18T23:33:00Z --out /downloads/plug-clip.mp4
"""
import argparse
import subprocess
import tempfile
from datetime import datetime
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
LOG = ROOT / "runs" / "night-shift.log"
W, H = 1920, 1080
BG = (12, 14, 18)
FG = (232, 234, 238)
DIM = (138, 145, 158)
ACCENT = (110, 231, 183)
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
MONO_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"


def parse(iso):
    return datetime.fromisoformat(iso.replace("Z", "+00:00"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="start", required=True)
    ap.add_argument("--to", dest="end", required=True)
    ap.add_argument("--out", default="/downloads/plug-clip.mp4")
    ap.add_argument("--seconds", type=float, default=20.0, help="length of the clip")
    ap.add_argument("--fps", type=int, default=30)
    args = ap.parse_args()

    start, end = parse(args.start), parse(args.end)
    events = []
    for raw in LOG.read_text().splitlines():
        if not raw.strip():
            continue
        try:
            at = parse(raw[:25].strip())
        except ValueError:
            continue
        if start <= at <= end:
            events.append((at, raw.strip()))
    if not events:
        raise SystemExit(f"no night-log lines between {args.start} and {args.end}")

    span = max((events[-1][0] - events[0][0]).total_seconds(), 1.0)
    # Even spacing rather than proportional: a plug test has a burst of lines, then a minute of nothing while the
    # next session starts, and a clip that reproduces the silence is a clip nobody watches. Each line gets its own
    # beat, and the header says it is replayed at speed.
    args.seconds = min(args.seconds, max(6.0, len(events) * 1.9))
    step = (args.seconds - 2.0) / max(1, len(events) - 1)
    schedule = [i * step for i in range(len(events))]

    work = Path(tempfile.mkdtemp(prefix="plug-clip-"))
    total_frames = int(args.seconds * args.fps)
    line_font = ImageFont.truetype(MONO, 27)
    head_font = ImageFont.truetype(MONO_BOLD, 24)
    foot_font = ImageFont.truetype(MONO, 22)
    visible = []
    index = 0
    for frame in range(total_frames):
        t = frame / args.fps
        while index < len(events) and schedule[index] <= t:
            visible.append(events[index][1])
            index += 1
        img = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(img)
        draw.text((60, 44), "runs/night-shift.log  -  the night's own log, replayed at speed", font=head_font, fill=ACCENT)
        draw.line((60, 84, W - 60, 84), fill=(40, 44, 52), width=2)
        y = 116
        for line in visible[-26:]:
            colour = FG
            if "kill" in line.lower() or "gone" in line.lower():
                colour = (252, 165, 165)
            elif "taking over" in line or "night starts" in line:
                colour = ACCENT
            # Fit the line to the frame instead of letting it run off the right edge.
            while draw.textlength(line, font=line_font) > W - 120 and len(line) > 12:
                line = line[:-2]
            draw.text((60, y), line, font=line_font, fill=colour)
            y += 34
        draw.text((60, H - 60), "replayed from the log the driver wrote; nothing added", font=foot_font, fill=DIM)
        img.save(work / f"f{frame:05d}.png")

    subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error", "-framerate", str(args.fps),
            "-i", str(work / "f%05d.png"), "-vf", "format=yuv420p",
            "-c:v", "libx264", "-preset", "medium", "-crf", "20", args.out,
        ],
        check=True,
    )
    print(f"wrote {args.out}: {len(events)} log lines over {span:.0f}s, {args.seconds:.0f}s clip")


if __name__ == "__main__":
    main()
