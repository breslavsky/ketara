"""The bench's rendered files: a film built and rendered to a file by an engine, as a worker renders it (the
launcher's ``render <project> --out ... --workers --shards --quality``), and two engines' files held to each other:
what the file is (codec, size, rate, colour tags, the number of frames, the sound's format and length), its picture
frame by frame, and its sound sample by sample.

    python -m bench render [--engine <launcher.mjs>] [--out <dir>] [--only ...]
    python -m bench compare-renders <reference> <dir>
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any

from bench import bench

# The films rendered: one with sound and motion, one with a video file and a cut of sound, one with shaders, a long
# one, and one whose videos move, grow and blur. Each in several windows, so the joins are in the file.
RENDERED = ("starter", "media", "effects", "sequence", "video-moves")
WINDOWS = 3
# What else a film is rendered as, by the name of the file: a draft (half the size), and 10 bits a channel, where
# the videos go round the 8-bit canvas (`media`, `video-moves`) or the window falls back to it (`effects`).
ALSO = {"starter": {"draft": ["--quality", "draft"]},
        "media": {"ten-hevc": ["--depth", "10"], "ten-av1": ["--depth", "10", "--codec", "av1"]},
        "video-moves": {"ten-hevc": ["--depth", "10"]},
        "effects": {"ten-hevc": ["--depth", "10"]}}
EVERY = 3                      # every third frame of a file is compared
SOUND_OFF = 0.02               # the difference of two sounds against the sound itself, by RMS
RENDER_TIMEOUT_S = 600
SHARD_DONE = re.compile(r"^\[node shard done\].*?(\d+)/(\d+) complete\s*$", re.M)


def render_film(engine: Path, name: str, path: Path, spec: dict[str, Any], out: Path) -> dict[str, Any]:
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    result: dict[str, Any] = {"ok": True, "files": {}}
    with tempfile.TemporaryDirectory(prefix=f"pm-bench-render-{name}-") as tmp:
        work = Path(tmp)
        src = work / "src"
        bench.workspace(path, spec, src)
        code, text, project = bench.build(engine, src, work, [])
        if code != 0 or bench.facts_of(text) is None:
            (out / "error.txt").write_text(bench.message_of(text), encoding="utf-8")
            return {"ok": False, "error": "the film was not built"}
        for quality, extra in {"final": [], **ALSO.get(name, {})}.items():
            argv = ["node", str(engine), "render", str(project), "--out", f"renders/{quality}.mp4", "--workers", "2", "--shards", str(WINDOWS), *extra]
            if shutil.which("nice"):
                argv = ["nice", "-n", "10", *argv]
            env = {"PATH": os.environ.get("PATH", ""), "HOME": os.environ.get("HOME", ""), "LANG": "en_US.UTF-8", "TMPDIR": str(work / "tmp"), "NO_COLOR": "1"}
            started = time.monotonic()
            done = subprocess.run(argv, cwd=project, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=RENDER_TIMEOUT_S)
            said = done.stdout.decode(errors="replace")
            rendered = project / "renders" / f"{quality}.mp4"
            if done.returncode != 0 or not rendered.exists():
                (out / "error.txt").write_text(bench.message_of(said), encoding="utf-8")
                return {"ok": False, "error": f"the {quality} render failed"}
            shutil.copy2(rendered, out / f"{quality}.mp4")
            steps = [(int(a), int(b)) for a, b in SHARD_DONE.findall(said)]
            result["files"][quality] = {"seconds": round(time.monotonic() - started, 2), "steps": len(steps), "of": steps[-1][1] if steps else 0, "fell_back": said.count("[two-plane fallback]"),
                                        "left": sorted(p.name for p in (project / "renders").iterdir() if p.name != f"{quality}.mp4" and not p.name.startswith("frame-"))}
    return result


def render(engine: Path, out: Path, only: list[str] | None = None, say=print) -> dict[str, Any]:
    out.mkdir(parents=True, exist_ok=True)
    record: dict[str, Any] = {"engine": str(engine), "films": {}}
    for name, path, spec in bench.films(list(only or RENDERED)):
        result = render_film(engine, name, path, spec, out / name)
        record["films"][name] = result
        say(f"{'ok  ' if result['ok'] else 'FAIL'} {name:<12} " + (", ".join(f"{q} {f['seconds']} s in {f['steps']} steps" for q, f in result["files"].items()) if result["ok"] else result["error"]))
    (out / "renders.json").write_text(json.dumps(record, ensure_ascii=False, indent=1), encoding="utf-8")
    return record


def file_facts(file: Path) -> dict[str, Any]:
    """What a rendered file is, without what an encoder is free in (its bitrate, its size in bytes)."""
    probed = json.loads(subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-show_streams", "-of", "json", str(file)], capture_output=True, check=True).stdout)
    facts: dict[str, Any] = {}
    for stream in probed["streams"]:
        if stream["codec_type"] == "video":
            facts["video"] = {key: stream.get(key) for key in ("codec_name", "profile", "width", "height", "pix_fmt", "r_frame_rate", "nb_read_frames", "color_range", "color_space",
                                                              "color_primaries", "color_transfer")}
        elif stream["codec_type"] == "audio":
            facts["audio"] = {key: stream.get(key) for key in ("codec_name", "sample_rate", "channels", "nb_read_frames")}
    return facts


def sound(file: Path):
    import numpy as np
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(file), "-f", "f32le", "-ar", "48000", "-ac", "2", "pipe:1"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def pictures(file: Path, facts: dict[str, Any]):
    """Every `EVERY`th frame of a file, read by the ffmpeg that wrote it (OpenCV's own build reads no AV1 on Linux)."""
    import numpy as np
    width, height = facts["video"]["width"], facts["video"]["height"]
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(file), "-vf", f"select=not(mod(n\\,{EVERY}))", "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "bgr24", "pipe:1"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.uint8).reshape(-1, height, width, 3)


def compare_file(reference: Path, candidate: Path, ssim_min: float = bench.SSIM_MIN) -> dict[str, Any]:
    import numpy as np
    one, other = file_facts(reference), file_facts(candidate)
    result: dict[str, Any] = {"facts": {"reference": one, "candidate": other, "same": one == other}}
    same_size = (one["video"]["width"], one["video"]["height"]) == (other["video"]["width"], other["video"]["height"])
    a, b = pictures(reference, one), pictures(candidate, other)
    worst = min((bench.ssim(x, y) for x, y in zip(a, b)), default=1.0) if same_size else 0.0
    result["frames"] = {"compared": min(len(a), len(b)), "worst": round(worst, 5), "same_length": one["video"]["nb_read_frames"] == other["video"]["nb_read_frames"]}
    if "audio" in one and "audio" in other:
        x, y = sound(reference), sound(candidate)
        n = min(len(x), len(y))
        level = float(np.sqrt(np.mean(x[:n].astype(np.float64) ** 2))) if n else 0.0
        off = float(np.sqrt(np.mean((x[:n].astype(np.float64) - y[:n]) ** 2))) if n else 0.0
        result["sound"] = {"samples": [len(x), len(y)], "level": round(level, 5), "off": round(off / level, 5) if level else 0.0}
    frames, heard = result["frames"], result.get("sound")
    result["ok"] = bool(result["facts"]["same"] and frames["same_length"] and frames["compared"] > 0 and frames["worst"] >= ssim_min
                        and (heard is None or (heard["samples"][0] == heard["samples"][1] and heard["off"] <= SOUND_OFF)))
    return result


def facts_of_renders(folder: Path) -> dict[str, Any]:
    """What every rendered file of a folder is: `{"film/name": file_facts}`, as the reference keeps it."""
    return {f"{film.name}/{file.stem}": file_facts(file) for film in sorted(p for p in folder.iterdir() if p.is_dir()) for file in sorted(film.glob("*.mp4"))}


def compare_renders(reference: Path, candidate: Path, say=print) -> dict[str, Any]:
    result: dict[str, Any] = {"films": {}}
    for film in sorted(p for p in reference.iterdir() if p.is_dir()):
        for file in sorted(film.glob("*.mp4")):
            other = candidate / film.name / file.name
            name = f"{film.name}/{file.stem}"
            if not other.exists():
                result["films"][name] = {"ok": False, "error": "the candidate has no such file"}
                say(f"FAIL {name:<18} the candidate has no such file")
                continue
            found = compare_file(file, other)
            result["films"][name] = found
            heard = found.get("sound")
            say(f"{'ok  ' if found['ok'] else 'FAIL'} {name:<18} {'the same file facts' if found['facts']['same'] else 'file facts differ'}, {found['frames']['compared']} frames, worst ssim "
                f"{found['frames']['worst']:.4f}" + (f", sound off by {heard['off']:.4f} of its level" if heard else ", silent"))
    result["ok"] = bool(result["films"]) and all(f["ok"] for f in result["films"].values())
    return result
