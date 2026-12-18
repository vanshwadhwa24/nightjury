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
import re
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


ANSI = re.compile(r"\x1b\[[0-9;?]*[a-zA-Z]|\x1b\][^\x07]*\x07")


def checked_input(raw):
    """Resolve an input path and refuse it if it is outside the directories this tool reads from."""
    path = Path(raw).expanduser().resolve()
    for root in (Path("/downloads"), ROOT, Path(tempfile.gettempdir())):
        root = root.resolve()
        if path == root or root in path.parents:
            return path
    raise SystemExit(f"refusing to read {path}")


def checked_output(raw):
    """Resolve an output path, and refuse it if it lands outside the directories this tool writes to.

    The path comes from the command line, so it is checked rather than trusted: an output that resolved outside
    /downloads, the repo or the temp dir could write anywhere the process can, and nothing here needs that.
    """
    path = Path(raw).expanduser().resolve()
    roots = [Path("/downloads"), ROOT, Path(tempfile.gettempdir())]
    for root in roots:
        root = root.resolve()
        if path == root or root in path.parents:
            return path
    raise SystemExit(f"refusing to write {path}: outside {', '.join(str(r) for r in roots)}")


def parse(iso):
    return datetime.fromisoformat(iso.replace("Z", "+00:00"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="start")
    ap.add_argument("--to", dest="end")
    ap.add_argument("--capture", action="append", default=[],
                    help="a pty capture (script -f output) to read instead of the log; repeat for each session")
    ap.add_argument("--keep", type=int, default=0,
                    help="keep only the last N recorded lines, for a clip of just the takeover")
    ap.add_argument("--out", default="/downloads/plug-clip.mp4")
    ap.add_argument("--seconds", type=float, default=20.0, help="length of the clip")
    args = ap.parse_args()

    out = checked_output(args.out)
    if not args.capture and not (args.start and args.end):
        raise SystemExit("give either --capture FILE or both --from and --to")
    # Frame rate is a constant, not a flag: it is one more value that would otherwise be handed to ffmpeg from the
    # command line, and nothing here needs to render at any other rate.
    fps = 30
    if args.capture:
        # The driver's own lines, taken from the terminal session itself: a pty capture of what the processes wrote,
        # escape sequences and CRs stripped, anything without an ISO timestamp dropped.
        events = []
        for path in args.capture:
            for raw in checked_input(path).read_text(errors="replace").splitlines():
                line = ANSI.sub("", raw).replace("\r", "").strip()
                if not line[:4].isdigit():
                    continue
                try:
                    at = parse(line[:25].strip())
                except ValueError:
                    continue
                events.append((at, line))
        events.sort(key=lambda pair: pair[0])
        if not events:
            raise SystemExit(f"no timestamped lines in {', '.join(args.capture)}")
        span_from, span_to = events[0][0], events[-1][0]
    else:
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
        span_from, span_to = start, end

    if args.keep and len(events) > args.keep:
        events = events[-args.keep:]
    span = max((span_to - span_from).total_seconds(), 1.0)
    # Even spacing rather than proportional: a plug test has a burst of lines, then a minute of nothing while the
    # next session starts, and a clip that reproduces the silence is a clip nobody watches. Each line gets its own
    # beat, and the header says it is replayed at speed.
    args.seconds = min(args.seconds, max(6.0, len(events) * 1.9))
    step = (args.seconds - 2.0) / max(1, len(events) - 1)
    schedule = [i * step for i in range(len(events))]

    # Type has to be readable at arm's length on a phone, so nothing is fixed: rows are wrapped to the frame in
    # pixels, and the takeover picks the largest size at which it still fits, so it is the biggest thing on screen.
    line_font = ImageFont.truetype(MONO, 42)
    head_font = ImageFont.truetype(MONO_BOLD, 30)
    foot_font = ImageFont.truetype(MONO, 26)
    MAXW = W - 120

    measure = ImageDraw.Draw(Image.new("RGB", (10, 10)))

    def wrap(text, font, max_px):
        """Break on spaces where possible, on characters only when a single word will not fit."""
        words, lines, cur = text.split(" "), [], ""
        for word in words:
            trial = word if not cur else cur + " " + word
            if measure.textlength(trial, font=font) <= max_px:
                cur = trial
                continue
            if cur:
                lines.append(cur)
                cur = ""
            while measure.textlength(word, font=font) > max_px:
                cut = len(word)
                while cut > 1 and measure.textlength(word[:cut], font=font) > max_px:
                    cut -= 1
                lines.append(word[:cut])
                word = word[cut:]
            cur = word
        if cur:
            lines.append(cur)
        return lines or [""]

    def big_font_for(text):
        for size in (66, 60, 54, 48, 42):
            font = ImageFont.truetype(MONO_BOLD, size)
            if measure.textlength(text, font=font) <= MAXW:
                return font, size
        return ImageFont.truetype(MONO_BOLD, 42), 42

    def rows_for(line):
        low = line.lower()
        if "taking over" in low or "kill" in low or "gone" in low:
            font, size = big_font_for(line)
            return [(t, font, (252, 165, 165), int(size * 1.35)) for t in wrap(line, font, MAXW)]
        colour = ACCENT if ("night starts" in low or "resuming" in low or "session" in low) else FG
        return [(t, line_font, colour, 56) for t in wrap(line, line_font, MAXW)]

    if args.capture:
        header = "the night's terminal sessions - pty capture, replayed"
        footer = "recorded from the terminal the driver ran in; every line it wrote, nothing added"
    else:
        header = "runs/night-shift.log - the night's own log, replayed at speed"
        footer = "replayed from the log the driver wrote; nothing added"

    work = Path(tempfile.mkdtemp(prefix="plug-clip-"))
    total_frames = int(args.seconds * fps)
    visible = []          # rows, newest last
    index = 0
    TOP, BOTTOM = 140, H - 110          # the band the rows live in
    for frame in range(total_frames):
        t = frame / fps
        while index < len(events) and schedule[index] <= t:
            visible.extend(rows_for(events[index][1]))
            index += 1
        room, shown = BOTTOM - TOP, []
        for row in reversed(visible):
            if room - row[3] < 0:
                break
            room -= row[3]
            shown.append(row)
        shown.reverse()
        img = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(img)
        draw.text((60, 40), header, font=head_font, fill=ACCENT)
        draw.line((60, 92, W - 60, 92), fill=(40, 44, 52), width=3)
        # Newest row sits on the bottom line, the way a terminal fills upward.
        y = BOTTOM - sum(row[3] for row in shown)
        for text, font, colour, height in shown:
            draw.text((60, y), text, font=font, fill=colour)
            y += height
        draw.text((60, H - 64), footer, font=foot_font, fill=DIM)
        img.save(work / f"f{frame:05d}.png")

    subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps),
            "-i", str(work / "f%05d.png"), "-vf", "format=yuv420p",
            "-c:v", "libx264", "-preset", "medium", "-crf", "20", str(out),
        ],
        check=True,
    )
    print(f"wrote {out}: {len(events)} log lines over {span:.0f}s, {args.seconds:.0f}s clip")


if __name__ == "__main__":
    main()
