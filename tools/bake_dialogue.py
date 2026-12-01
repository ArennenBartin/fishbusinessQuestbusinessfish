"""Split recorded dialogue batches at the pauses between lines and make the game clip index.

Run with a directory containing batches.json and the corresponding <id>.mp3
recordings. Each batch specifies an id and an ordered list of clip keys. Use a
null key to skip an excerpt. The recordings use 2.5-second breaks between lines.
An optional corrections.json maps clip keys to [batch id, start, end] in
seconds for recordings that need hand-checked boundaries.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "public/commute/audio/dialogue"
INDEX = ROOT / "src/commute/dialogue-clips.json"


def cuts(path, expected):
    duration = float(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=nw=1:nk=1", str(path),
    ], text=True))
    if not expected:
        return [(0, duration)]
    result = subprocess.run([
        "ffmpeg", "-hide_banner", "-i", str(path), "-af", "silencedetect=n=-42dB:d=0.85",
        "-f", "null", "-",
    ], capture_output=True, text=True, check=True)
    starts = []
    gaps = []
    for line in result.stderr.splitlines():
        start = re.search(r"silence_start: ([0-9.]+)", line)
        end = re.search(r"silence_end: ([0-9.]+)", line)
        if start:
            starts.append(float(start[1]))
        if end and starts:
            a, b = starts.pop(), float(end[1])
            if a > 0.08 and b < duration - 0.08:
                gaps.append((a, b))
    long_gaps = [gap for gap in gaps if gap[1] - gap[0] >= 1.15]
    if len(long_gaps) >= expected:
        gaps = long_gaps
    if len(gaps) < expected:
        raise ValueError(f"Found {len(gaps)} of {expected} pauses between lines")
    # Long takes occasionally add a dramatic pause. Prefer gaps close to the
    # inserted break duration over shorter pauses inside a line.
    selected = sorted(sorted(gaps, key=lambda gap: abs(gap[1] - gap[0] - 2.5))[:expected])
    return list(zip([0, *[b - 0.085 for _, b in selected]], [*[a + 0.10 for a, _ in selected], duration]))


def bake(directory, batch, corrections):
    source = directory / f"{batch['id']}.mp3"
    if not source.exists():
        return source.stem, "Recording unavailable"
    try:
        lines = batch["keys"]
        boundaries = cuts(source, len(lines) - 1)
        for key, (start, end) in zip(lines, boundaries):
            if key is None:
                continue
            corrected = corrections.get(key)
            if corrected:
                batch_id, start, end = corrected
                if batch_id != source.stem:
                    raise ValueError(f"Correction for {key} belongs to {batch_id}")
            if end - start < 0.1:
                raise ValueError(f"Clip {key} is too short to contain a line")
            target = OUTPUT / f"{key}.mp3"
            if target.exists() and not corrected:
                continue
            temporary = target.with_suffix(".tmp.mp3")
            subprocess.run([
                "ffmpeg", "-v", "error", "-nostdin", "-y", "-ss", f"{start:.4f}",
                "-i", str(source), "-t", f"{end - start:.4f}", "-ac", "1",
                "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "48k", str(temporary),
            ], check=True)
            temporary.replace(target)
    except (ValueError, subprocess.CalledProcessError) as exc:
        return source.stem, str(exc)
    return source.stem, None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recordings", type=Path)
    args = parser.parse_args()
    batches = json.loads((args.recordings / "batches.json").read_text())
    corrections_file = args.recordings / "corrections.json"
    corrections = json.loads(corrections_file.read_text()) if corrections_file.is_file() else {}
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as workers:
        results = list(workers.map(lambda batch: bake(args.recordings, batch, corrections), batches))
    keys = {key for batch in batches for key in batch["keys"] if key and (OUTPUT / f"{key}.mp3").is_file()}
    INDEX.write_text(json.dumps(sorted(keys), indent=2) + "\n")
    for name, error in results:
        if error:
            print(f"{name}: {error}")
    print(f"{len(keys)} voiced lines")
    return int(any(error for _, error in results))


if __name__ == "__main__":
    raise SystemExit(main())
