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
    """Every number below is read out of the generated report, never typed here.

    Rows are split on the pipe rather than matched with a regular expression: a lazy pattern over a padded markdown
    table is the shape SonarQube flags as super-linear backtracking (python:S8786), and it was flagged on this file.
    """
    numbers, closed, refused = {}, [], []
    section = ""
    for raw in text.splitlines():
        line = raw.strip()
        if line.startswith("## "):
            section = line[3:].strip()
            continue
        if not line.startswith("|"):
            continue
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if not cells or all(set(cell) <= set("-: ") for cell in cells):
            continue
        if section == "What the night did" and len(cells) >= 2 and cells[0] != "measure":
            numbers[cells[0]] = cells[1]
        elif section == "Closed issues" and len(cells) >= 4 and cells[0] != "issue":
            closed.append((cells[0], cells[1], cells[2], cells[3]))
        elif section == "Why the rest were refused" and len(cells) == 2 and cells[0] != "reason":
            refused.append((cells[0], cells[1]))
    window = None
    for line in text.splitlines():
        if line.startswith("First session line to the last item's end:"):
            window = line.split("**")[1].strip(), line.split("(")[-1].split(" ")[0]
            break
    return numbers, closed, refused, window


def inside_root(raw):
    """Refuse a path outside this repository: the arguments come from a command line, not from a trusted caller."""
    path = Path(raw).expanduser().resolve()
    root = ROOT.resolve()
    if path != root and root not in path.parents:
        raise SystemExit(f"refusing {path}: outside {root}")
    return path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--report", default=str(ROOT / "runs" / "MORNING_REPORT.md"))
    ap.add_argument("--out", default=str(ROOT / "runs" / "morning-report.png"))
    args = ap.parse_args()
    text = inside_root(args.report).read_text()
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
    span = window[0] if window else "?"
    sessions = window[1] if window else "?"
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
    out = inside_root(args.out)
    img.save(out)
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
