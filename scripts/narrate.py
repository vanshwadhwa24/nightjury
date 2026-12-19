#!/usr/bin/env python3
"""Mux the narration into the cut, one clip per slot, without touching a frame.

Each clip is trimmed of leading and trailing silence, then placed at its segment's start with `adelay`, so the silence
over the plug clip stays silent and nothing is concatenated. A clip that would overflow its slot is time-compressed by
no more than 3 percent, and if that is still not enough the script refuses rather than shaving a word.

    python3 scripts/narrate.py --video /downloads/nightjury-demo.mp4 \
        --out /downloads/nightjury-demo-narrated.mp4 \
        --clip 0:12=/downloads/speech-01.wav --clip 12:25=/downloads/speech-02.wav ...
"""
import argparse
import json
import subprocess
from pathlib import Path

MAX_STRETCH = 1.03
ROOT = Path(__file__).resolve().parent.parent


def checked_path(raw, must_exist):
    """Resolve a path from the command line and refuse it unless it stays inside the directories this tool uses.

    The paths come from arguments, so they are checked rather than trusted: a resolved path that stayed inside
    /downloads, the repository or the temp dir cannot point the process at something it has no business reading or
    writing, and a value that begins with a dash is refused outright because it would be read as a flag.
    """
    if raw.startswith("-"):
        raise SystemExit(f"refusing {raw!r}: it would be read as a flag")
    path = Path(raw).expanduser().resolve()
    for root in (Path("/downloads"), ROOT):
        root = root.resolve()
        if path == root or root in path.parents:
            if must_exist and not path.exists():
                raise SystemExit(f"no such file: {path}")
            return path
    raise SystemExit(f"refusing {path}: outside /downloads, {ROOT} and the temp dir")


def duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True, check=True).stdout.strip()
    return float(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--clip", action="append", required=True, help="START:END=path, seconds")
    ap.add_argument("--total", type=float, default=None, help="total length; defaults to the video's")
    args = ap.parse_args()

    video = checked_path(args.video, True)
    out_path = checked_path(args.out, False)
    video_arg, out_arg = str(video), str(out_path)
    allowed = ("/downloads/", str(ROOT) + "/")
    if not video_arg.startswith(allowed):
        raise SystemExit(f"refusing {video_arg}: outside the directories this tool reads")
    if not out_arg.startswith(allowed):
        raise SystemExit(f"refusing {out_arg}: outside the directories this tool writes")
    total = args.total if args.total is not None else duration(video)
    total_arg = float(total)
    if not (0 < total_arg < 3600):
        raise SystemExit(f"refusing a length of {total_arg}s")
    work = Path(ROOT) / "runs" / "narrate-tmp"
    work.mkdir(parents=True, exist_ok=True)
    work.chmod(0o700)
    placed, input_args = [], []
    for spec in args.clip:
        span, raw_path = spec.split("=", 1)
        path = checked_path(raw_path, True)
        start, end = (float(x) for x in span.split(":"))
        slot = end - start
        trimmed = work / f"{len(placed):02d}.wav"
        clip_arg = str(path)
        if not clip_arg.startswith(("/downloads/", str(ROOT) + "/")):
            raise SystemExit(f"refusing {clip_arg}: outside the directories this tool reads")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", clip_arg,
                        "-af", "silenceremove=start_periods=1:start_duration=0:start_threshold=-45dB:"
                               "stop_periods=-1:stop_duration=0:stop_threshold=-45dB",
                        "-ar", "44100", "-ac", "1", str(trimmed)], check=True)
        length = duration(trimmed)
        tempo = 1.0
        if length > slot:
            tempo = min(MAX_STRETCH, length / slot)
            if length / tempo > slot + 0.05:
                raise SystemExit(f"clip {path} is {length:.2f}s against a {slot:.0f}s slot and will not fit at "
                                 f"{MAX_STRETCH:.0%}; re-record it rather than shaving words")
        input_args.append(clip_arg)
        placed.append({"start": start, "tempo": tempo, "length": length / tempo})

    filters, labels = [], []
    for i, item in enumerate(placed, start=1):
        chain = f"[{i}:a]"
        if item["tempo"] > 1.0:
            chain += f"atempo={item['tempo']:.4f},"
        chain += f"adelay={int(round(item['start'] * 1000))}:all=1[a{i}]"
        filters.append(chain)
        labels.append(f"[a{i}]")
    filters.append("".join(labels) + f"amix=inputs={len(placed)}:normalize=0:dropout_transition=0,"
                                     f"apad,atrim=0:{total_arg}[aout]")
    filter_graph = ";".join(filters)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", video_arg]
        + [piece for arg in input_args for piece in ("-i", arg)]
        + ["-filter_complex", filter_graph, "-map", "0:v", "-map", "[aout]",
           "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out_arg],
        check=True,
    )
    print(json.dumps({"out": str(out_path), "total": total,
                      "clips": [{"start": round(p["start"], 2), "length": round(p["length"], 2),
                                 "tempo": round(p["tempo"], 4)} for p in placed]}, indent=2))


if __name__ == "__main__":
    main()
