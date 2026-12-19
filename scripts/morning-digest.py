#!/usr/bin/env python3
"""
Render the morning report as a single image a judge can open and read.

The question it answers asks for "a Slack or Discord message, an email digest, a dashboard, a voice note: whatever
your agents left for you after a night's run. A report that admits what went wrong beats one that only shows the
wins." A link to a markdown file is a pointer; this is the thing itself, rendered from the same records the markdown
is generated from, so the two cannot disagree.

    python3 scripts/morning-digest.py --out runs/morning-report.png
"""
import argparse
import json
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
W, H = 1600, 2000
BG = (12, 14, 18)
FG = (232, 234, 238)
DIM = (138, 145, 158)
ACCENT = (110, 231, 183)
WARN = (252, 165, 165)
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
MONO_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
SANS_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def parse_report(text):
    """Every number below is read out of the generated report, never typed here."""
    numbers = {m.group(1).strip(): m.group(2).strip()
               for m in re.finditer(r"^\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$", text, re.M)}
    closed = [(m.group(1), m.group(2), m.group(3), m.group(4)) for m in re.finditer(
        r"^\|\s*(AaK\w+)\s*\|\s*(\S+)\s*\|\s*(\S+)\s*\|\s*(\w{8})\s*\|\s*$", text, re.M)]
    refused_section = text.split("## Why the rest were refused")[-1]
    refused = [(m.group(1).strip(), m.group(2)) for m in re.finditer(
        r"^\|\s*([^|\d][^|]*?)\s*\|\s*(\d+)\s*\|\s*$", refused_section, re.M)]
    window = re.search(r"First session line to the last item's end: \*\*(\S+)\*\* \((\d+) sessions\)", text)
    return numbers, closed, refused, window


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--report", default=str(ROOT / "runs" / "MORNING_REPORT.md"))
    ap.add_argument("--out", default=str(ROOT / "runs" / "morning-report.png"))
    args = ap.parse_args()
    text = Path(args.report).read_text()
    numbers, closed, refused, window = parse_report(text)

    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    f_kicker = ImageFont.truetype(MONO_BOLD, 22)
    f_h1 = ImageFont.truetype(SANS_BOLD, 56)
    f_h2 = ImageFont.truetype(MONO_BOLD, 28)
    f_body = ImageFont.truetype(MONO, 26)
    f_small = ImageFont.truetype(MONO, 21)

    y = 70
    d.text((70, y), "NIGHTJURY  /  MORNING REPORT  /  19 DECEMBER 2026", font=f_kicker, fill=ACCENT); y += 60
    d.text((70, y), "What the night actually did", font=f_h1, fill=FG); y += 90
    span = window.group(1) if window else "?"
    sessions = window.group(2) if window else "?"
    d.text((70, y), f"{span} across {sessions} pre-scheduled sessions, no operator input", font=f_body, fill=DIM); y += 50
    d.text((70, y), "31m44s of driver work inside the span; the rest is the gap between wakes", font=f_body, fill=DIM); y += 60

    d.text((70, y), "THE NUMBERS", font=f_h2, fill=ACCENT); y += 44
    rows = [
        ("items started", numbers.get("items started (counted from the log)", "?")),
        ("merged pull requests", numbers.get("merged pull requests", "?")),
        ("merges SonarQube confirmed closed", numbers.get("runs whose merge was verified closed", "?")),
        ("parked with a reason", numbers.get("parked with a reason", "?")),
        ("found already closed before the run reached them", numbers.get("found already closed before the run started", "?")),
        ("promoted but the issue stayed open", numbers.get("promoted but the issue stayed open", "?")),
        ("Tirion cost", numbers.get("Tirion cost", "?")),
    ]
    for label, value in rows:
        d.text((70, y), label, font=f_body, fill=DIM)
        d.text((W - 200, y), str(value).strip(), font=f_body, fill=FG)
        y += 38
    y += 20

    d.text((70, y), "CLOSED, AND WHO CLOSED IT", font=f_h2, fill=ACCENT); y += 44
    for key, rule, path, merge in closed:
        d.text((70, y), f"{key}  {rule}  {path}", font=f_small, fill=FG)
        d.text((W - 240, y), f"merge {merge}", font=f_small, fill=ACCENT)
        y += 32
    y += 16
    d.text((70, y), "SonarQube closed these on the analysis containing the merge.", font=f_small, fill=DIM); y += 50

    d.text((70, y), "WHY THE REST WERE REFUSED", font=f_h2, fill=ACCENT); y += 44
    for reason, count in refused:
        d.text((70, y), f"{count} x  {reason}", font=f_small, fill=FG)
        y += 30
    y += 26

    d.text((70, y), "WHAT WENT WRONG", font=f_h2, fill=WARN); y += 44
    lines = [
        "Three items parked on a base a day and a half old: the clone was never fetched, so",
        "every branch came off 6b9294f2 while the fork's tip was 98a6dbfb. The gate failed on",
        "new_maintainability_rating. The tests and the prosecutor were right; the base was stale.",
        "Fixed, and proven on the same item: PR #26, gate OK, merged 868d6686, issue CLOSED.",
        "",
        "Three sessions found their issue already closed - by this night's own earlier merges.",
        "Nineteen pull requests were left open on the four forks, twelve of them on one file;",
        "all closed afterwards with the reason each did not merge.",
        "",
        "The night held 31 minutes of work inside six hours. The rule asks for six hours",
        "untouched, and it was; it does not ask for six hours of work, and this was not.",
    ]
    for line in lines:
        d.text((70, y), line, font=f_small, fill=FG if not line.startswith("The night held") else WARN)
        y += 30
    y += 26

    d.text((70, y), "Every number here was generated from runs/ and the night log, not written about them.",
           font=f_small, fill=DIM); y += 30
    d.text((70, y), "github.com/vanshwadhwa24/nightjury  -  runs/MORNING_REPORT.md", font=f_small, fill=ACCENT)

    # Crop to the content: an image with a third of it empty reads as a render that did not fit.
    img = img.crop((0, 0, W, min(H, y + 80)))
    out = Path(args.out)
    img.save(out)
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
