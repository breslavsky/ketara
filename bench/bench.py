"""The bench of the Pure Motion engine.

The engine is held to its own reference, kept in the repository (``reference/``): the document it keeps of a
film (``project.read()``, which the runner reads), the facts the wrapper prints, the frames it draws
at fixed times, what its small cases answer and what its rendered files are. A change of the engine that changes
any of them fails a test; when the change is meant, the reference is made again and its diff is read like code:

    python -m bench renew [--only name ...]

The bench began as the way to hold this engine to the closed one it replaced, and can still hold any two engines
to each other:

    python -m bench list
    python -m bench make [--engine <launcher.mjs>] [--out <dir>] [--only name ...]
    python -m bench compare <reference dir> <candidate dir> [--ssim 0.98] [--report <dir>]
                                                 [--part document|frames|all] [--allow layout facts ...]

An engine is built in stages, so the comparison can be asked for a part: ``--part document`` leaves the frames
out, and ``--allow`` lets differences of the kinds named pass (``layout``: places and sizes a layout gives;
``text``, ``animation``, ``other``; ``facts``: what the wrapper prints).

``make`` builds every film of ``corpus/`` exactly as a worker does (a copy of
the kit and the assets of ``bench/project``, the film as ``film.js``, the runner ``runner/film.mjs``)
and keeps per film ``document.json``, ``facts.json`` and ``frames/``. An engine
is its launcher: a script that takes ``build <script>`` as ``engine/engine.mjs``
does. ``pack`` turns what ``make`` kept into the reference of the repository (``reference/``). ``compare`` exits with 1 when a film differs.

A film of the corpus is ``corpus/<name>.js``. Its first line may be
``// bench {...}``: ``fonts`` (families of the font library to install whole),
``times`` (seconds to draw; else up to twelve spread over the film), ``film`` (a
path in the repository to take the film from instead of this file) and
``refused`` (the film must be refused: what is compared is that both refuse, in the same words).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CORPUS = HERE / "corpus"
# What a film's source stands in when it is built: the kit as `lib/`, the fonts the corpus sets text in (whole
# files with what each holds and how wide its characters are), a sound, and the starter film.
TEMPLATE = HERE / "project"
WRAPPER = ROOT / "runner" / "film.mjs"
CAPTURE = HERE / "capture.mjs"
ENGINE = ROOT / "engine" / "engine.mjs"
ENGINE_HOME = ENGINE.parent
# What the engine is held to, kept in the repository: what it made itself of the corpus on the day the record names
# (documents, facts, refusals, frames at a third of their size, the small cases' answers, what its rendered files
# are). Made again by `renew` when a change of the engine is meant to change them, and looked at before it is kept.
REFERENCE = HERE / "reference"
PACKED_WIDTH = 640
BUILD_TIMEOUT_S = 300
SSIM_MIN = 0.98        # a frame below it differs; agreed per stage, never loosened to pass one
CHANGED_OVER = 16      # a pixel whose channel moved by more than this (of 255) has changed
ID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
TIMESTAMPS = {"createdAt", "modifiedAt"}


def data_dir() -> Path:
    """Where a reference made by hand goes when no folder is named: the machine's temporary folder, never the repository."""
    return Path(tempfile.gettempdir()) / "ketara-bench"


# ---- the corpus

def spec_of(text: str) -> dict[str, Any]:
    first = text.split("\n", 1)[0]
    return json.loads(first.removeprefix("// bench")) if first.startswith("// bench") else {}


def films(only: list[str] | None = None) -> list[tuple[str, Path, dict[str, Any]]]:
    found = [(p.stem, p, spec_of(p.read_text(encoding="utf-8"))) for p in sorted(CORPUS.glob("*.js"))]
    if only:
        missing = set(only) - {name for name, _, _ in found}
        if missing:
            raise SystemExit(f"no such film in the corpus: {', '.join(sorted(missing))}")
        found = [f for f in found if f[0] in only]
    return found


def workspace(path: Path, spec: dict[str, Any], src: Path) -> None:
    """The film's source as a project has it: the kit and the assets, the film as film.js."""
    shutil.copytree(TEMPLATE, src, symlinks=False, ignore=shutil.ignore_patterns("renders", "__pycache__"))
    if (CORPUS / "assets").is_dir():
        shutil.copytree(CORPUS / "assets", src / "assets" / "bench")
    film = (ROOT / spec["film"]) if spec.get("film") else path
    for name in ("film.js", "__film__.js"):
        shutil.copy2(film, src / name)
    shutil.copy2(WRAPPER, src / "__harness__.mjs")
    shutil.copy2(CAPTURE, src / "__bench__.mjs")


# ---- one film through one engine

def build(engine: Path, src: Path, work: Path, frames: list[float]) -> tuple[int, str, Path]:
    project, read = work / "project", work / "read.json"
    shutil.rmtree(project, ignore_errors=True)
    read.unlink(missing_ok=True)
    tmp = work / "tmp"
    tmp.mkdir(exist_ok=True)
    env = {"PATH": os.environ.get("PATH", ""), "HOME": os.environ.get("HOME", ""), "LANG": "en_US.UTF-8", "TMPDIR": str(tmp), "NO_COLOR": "1",
           "PURE_MOTION_PROJECT": str(project), "PURE_MOTION_FRAMES": json.dumps(frames), "PURE_MOTION_ENGINE": str(engine.parent if (engine.parent / "node_modules" / "@napi-rs" / "canvas").is_dir() else ENGINE_HOME),
           "PURE_MOTION_BENCH_READ": str(read)}
    argv = ["node", str(engine), "build", "__bench__.mjs"]
    if shutil.which("nice"):       # a developer's machine stays usable while the corpus is drawn
        argv = ["nice", "-n", "10", *argv]
    try:
        done = subprocess.run(argv, cwd=src, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=BUILD_TIMEOUT_S)
    except subprocess.TimeoutExpired:
        return 124, f"the engine did not finish in {BUILD_TIMEOUT_S} s", project
    return done.returncode, done.stdout.decode(errors="replace"), project


def facts_of(out: str) -> dict[str, Any] | None:
    line = next((ln for ln in out.splitlines() if ln.startswith("HARNESS ")), None)
    return json.loads(line.removeprefix("HARNESS ")) if line else None


def message_of(out: str) -> str:
    """What the engine said was wrong, without its stack."""
    lines = [ln for ln in out.splitlines() if ln.strip() and not ln.lstrip().startswith("at ") and not ln.startswith(("HARNESS ", "FRAME ", "frame "))]
    return "\n".join(lines[-6:])[:1200]


def default_times(duration: float, fps: float) -> list[float]:
    last = max(0.0, duration - 1 / fps)
    count = max(2, min(12, round(duration / 0.25) + 1))
    return sorted({round(round(i * last / (count - 1) * fps) / fps, 4) for i in range(count)})


def make_film(engine: Path, name: str, path: Path, spec: dict[str, Any], out: Path) -> dict[str, Any]:
    started = time.monotonic()
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    with tempfile.TemporaryDirectory(prefix=f"pm-bench-{name}-") as tmp:
        work = Path(tmp)
        src = work / "src"
        workspace(path, spec, src)
        code, text, project = build(engine, src, work, [])
        facts = facts_of(text)
        if code != 0 or facts is None:
            (out / "error.txt").write_text(message_of(text), encoding="utf-8")
            return {"ok": bool(spec.get("refused")), "refused": True, "seconds": round(time.monotonic() - started, 2)}
        if spec.get("refused"):
            return {"ok": False, "error": "the film was to be refused and was built", "seconds": round(time.monotonic() - started, 2)}
        times = [float(t) for t in spec.get("times") or default_times(float(facts["duration"]), float(facts.get("fps") or 30))]
        code, text, project = build(engine, src, work, times)
        facts = facts_of(text)
        if code != 0 or facts is None:
            (out / "error.txt").write_text(message_of(text), encoding="utf-8")
            return {"ok": False, "error": "the film was built and its frames were not drawn", "seconds": round(time.monotonic() - started, 2)}
        shutil.copy2(work / "read.json", out / "document.json")
        (out / "facts.json").write_text(json.dumps(facts, ensure_ascii=False, indent=1), encoding="utf-8")
        (out / "frames").mkdir()
        for i, _ in enumerate(times):
            shutil.copy2(project / "renders" / f"frame-{i:03d}.png", out / "frames" / f"{i:03d}.png")
        said = [json.loads(ln.removeprefix("FRAME ")).get("diagnostics") or [] for ln in text.splitlines() if ln.startswith("FRAME ")]
        return {"ok": True, "times": times, "duration": facts["duration"], "diagnostics": sum(len(d) for d in said), "seconds": round(time.monotonic() - started, 2)}


def make(engine: Path, out: Path, only: list[str] | None = None, say=print) -> dict[str, Any]:
    out.mkdir(parents=True, exist_ok=True)
    record_file = out / "bench.json"
    record = json.loads(record_file.read_text()) if record_file.exists() and only else {"films": {}}
    record["engine"] = str(engine)
    for name, path, spec in films(only):     # one film at a time: the machine is somebody's
        result = make_film(engine, name, path, spec, out / name)
        record["films"][name] = result
        say(f"{'ok  ' if result['ok'] else 'FAIL'} {name:<16} {result['seconds']:>6.1f} s  "
            + ("refused" if result.get("refused") else result.get("error") or f"{len(result['times'])} frames of {result['duration']:g} s"))
    record_file.write_text(json.dumps(record, indent=1), encoding="utf-8")
    return record


# ---- the comparison

DRAWN = re.compile(r"-[0-9a-f]{10}\.png$")      # runner/film.mjs names an SVG's drawing by the SVG's own content


def normalized(doc: Any) -> Any:
    """A document without what differs between two builds of one film: ids (each named by the order it is first
    met in, with the keys sorted, so a reference to an id stays one), the times it was written at, the noise
    of the last digits."""
    names: dict[str, str] = {}

    def token(match: re.Match[str]) -> str:
        return names.setdefault(match.group(0), f"#{len(names) + 1}")

    def walk(value: Any) -> Any:
        if isinstance(value, dict):
            if DRAWN.search(str(value.get("name") or "")) and value.get("kind") == "image":
                # a picture the wrapper drew from an SVG: the same pixels, packed into other bytes by another machine's PNG writer
                value = {**value, "byteSize": 0, "hash": "<drawn>", "uri": "fs:media/<drawn>.png"}
            return {key: walk(value[key]) for key in sorted(value) if key not in TIMESTAMPS}
        if isinstance(value, list):
            return [walk(item) for item in value]
        if isinstance(value, str):
            return ID.sub(token, value)
        if isinstance(value, float):
            return round(value, 4) + 0.0
        return value

    return walk(doc)


def flat(value: Any, at: str = "", out: dict[str, Any] | None = None) -> dict[str, Any]:
    """Every leaf by its path; a node is named in its path, so a difference says where it is."""
    out = {} if out is None else out
    if isinstance(value, dict):
        if not value:
            out[at] = {}
        for key, item in value.items():
            flat(item, f"{at}.{key}" if at else key, out)
    elif isinstance(value, list):
        if not value:
            out[at] = []
        for i, item in enumerate(value):
            label = item.get("name") if isinstance(item, dict) and isinstance(item.get("name"), str) and at.endswith(("children", "clips")) else None
            flat(item, f"{at}[{i}]" + (f"({label[:24]})" if label else ""), out)
    else:
        out[at] = value
    return out


def kind_of(path: str) -> str:
    if ".animations" in path or ".presetAnimations" in path or ".motion" in path or ".transitionIn" in path:
        return "animation"
    if re.search(r"\.(transform|size|autoLayout|layoutSizing|padding)\b", path):
        return "layout"
    if re.search(r"\.(text|font\w+|letterSpacing|lineHeight|align|typography)\b", path):
        return "text"
    return "other"


def differences(one: Any, other: Any, limit: int = 20, skip=None) -> dict[str, Any]:
    """``skip``: a test of a path; what it says yes to is left out of the comparison."""
    a, b = flat(one), flat(other)
    if skip:
        a, b = ({path: value for path, value in side.items() if not skip(path)} for side in (a, b))
    changed = [p for p in a if p in b and a[p] != b[p]]
    missing, extra = [p for p in a if p not in b], [p for p in b if p not in a]
    by: dict[str, int] = {}
    for path in (*changed, *missing, *extra):
        by[kind_of(path)] = by.get(kind_of(path), 0) + 1
    first = ([{"at": p, "reference": a[p], "candidate": b[p]} for p in changed[:limit]]
             + [{"at": p, "reference": a[p], "candidate": "(missing)"} for p in missing[:limit]]
             + [{"at": p, "reference": "(missing)", "candidate": b[p]} for p in extra[:limit]])
    return {"count": len(changed) + len(missing) + len(extra), "of": len(a), "by": by, "first": first[:limit]}


def ssim(one, other) -> float:
    """Structural similarity of two pictures of one size, on their luma (Wang et al. 2004: an 11 px Gaussian
    window, sigma 1.5): 1 for equal pictures."""
    import cv2
    import numpy as np
    a, b = (cv2.cvtColor(x, cv2.COLOR_BGR2GRAY).astype(np.float64) for x in (one, other))
    c1, c2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2
    blur = lambda x: cv2.GaussianBlur(x, (11, 11), 1.5)  # noqa: E731
    ma, mb = blur(a), blur(b)
    va, vb, cov = blur(a * a) - ma * ma, blur(b * b) - mb * mb, blur(a * b) - ma * mb
    return float((((2 * ma * mb + c1) * (2 * cov + c2)) / ((ma * ma + mb * mb + c1) * (va + vb + c2))).mean())


def frame_pair(reference: Path, candidate: Path) -> dict[str, Any]:
    import cv2
    import numpy as np
    a, b = cv2.imread(str(reference)), cv2.imread(str(candidate))
    if a is None or b is None:
        return {"ssim": 0.0, "changed": 1.0, "error": "a frame is missing"}
    if a.shape != b.shape and abs(a.shape[1] / a.shape[0] - b.shape[1] / b.shape[0]) < 0.01 and b.shape[1] > a.shape[1]:
        b = cv2.resize(b, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_AREA)      # a packed reference keeps its frames small
    if a.shape != b.shape:
        return {"ssim": 0.0, "changed": 1.0, "error": f"sizes differ: {a.shape[1]}x{a.shape[0]} and {b.shape[1]}x{b.shape[0]}"}
    moved = np.abs(a.astype(np.int16) - b.astype(np.int16)).max(axis=2)
    return {"ssim": round(ssim(a, b), 5), "changed": round(float((moved > CHANGED_OVER).mean()), 5), "largest": int(moved.max())}


def sheet(reference: Path, candidate: Path, out: Path) -> None:
    """The reference, the candidate and where they differ (four times stronger), side by side at half size."""
    import cv2
    import numpy as np
    a, b = cv2.imread(str(reference)), cv2.imread(str(candidate))
    if a is None or b is None or a.shape != b.shape:
        return
    moved = np.clip(np.abs(a.astype(np.int16) - b.astype(np.int16)) * 4, 0, 255).astype(np.uint8)
    row = np.hstack([a, b, moved])
    out.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), cv2.resize(row, (row.shape[1] // 2, row.shape[0] // 2), interpolation=cv2.INTER_AREA))


def read_json(path: Path) -> Any:
    """A JSON file, or the same file packed (`.gz` beside its name)."""
    import gzip
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return json.loads(gzip.decompress(Path(f"{path}.gz").read_bytes()).decode("utf-8"))


def pack(full: Path, out: Path, cases: dict[str, dict[str, Any]] | None = None, rendered: dict[str, Any] | None = None,
         only: list[str] | None = None, made: dict[str, Any] | None = None) -> None:
    """A reference made by `make` (and the cases and rendered files of the same engine) as it is kept in the
    repository: documents in their normal form and packed, frames `PACKED_WIDTH` wide. `only`: films to add to a
    reference that is there, or to make again; the rest of it stays as it is. `made`: what made it, for the record."""
    import gzip

    import cv2
    before = read_json(out / "bench.json") if only and (out / "bench.json").exists() else {"films": {}}
    if not only:
        shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True, exist_ok=True)
    squeezed = lambda value: gzip.compress(json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8"), mtime=0)  # noqa: E731
    for film in sorted(p for p in full.iterdir() if p.is_dir() and (not only or p.name in only)):
        to = out / film.name
        shutil.rmtree(to, ignore_errors=True)
        to.mkdir()
        if (film / "error.txt").exists():
            (to / "error.txt").write_text(TEMP_PATH.sub("<build>", (film / "error.txt").read_text(encoding="utf-8")), encoding="utf-8")
            continue
        (to / "document.json.gz").write_bytes(squeezed(normalized(read_json(film / "document.json"))))
        (to / "facts.json").write_text(json.dumps(normalized(read_json(film / "facts.json")), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        (to / "frames").mkdir()
        for frame in sorted((film / "frames").glob("*.png")):
            picture = cv2.imread(str(frame))
            width = min(PACKED_WIDTH, picture.shape[1])      # made smaller, never larger
            small = picture if width == picture.shape[1] else cv2.resize(picture, (width, round(picture.shape[0] * width / picture.shape[1])), interpolation=cv2.INTER_AREA)
            cv2.imwrite(str(to / "frames" / frame.name), small, [cv2.IMWRITE_PNG_COMPRESSION, 9])
    record = read_json(full / "bench.json")
    films = {**before["films"], **{name: {key: film[key] for key in ("ok", "times", "duration", "refused") if key in film} for name, film in record["films"].items() if not only or name in only}}
    (out / "bench.json").write_text(json.dumps({"made": made or before.get("made") or {}, "films": dict(sorted(films.items()))}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if cases is not None:
        kept = {name: ({"error": said["error"]} if "error" in said else {"doc": normalized(said["doc"])}) for name, said in sorted(cases.items())}
        (out / "cases.json.gz").write_bytes(squeezed(kept))
    if rendered is not None:
        (out / "renders.json").write_text(json.dumps(rendered, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def renew(only: list[str] | None = None, say=print) -> bool:
    """The reference made again by the engine as it is now: the corpus (or the films of `only`), the small cases,
    and, when the whole of it is made, the rendered files. False, and nothing kept, when a film does not come out
    as its header says it must (built, or refused)."""
    import datetime
    with tempfile.TemporaryDirectory(prefix="pm-bench-renew-") as tmp:
        work = Path(tmp)
        record = make(ENGINE, work / "full", only, say=say)
        if not all(film["ok"] for film in record["films"].values()):
            return False
        rendered = None
        if not only:
            from bench import renders
            if not all(film["ok"] for film in renders.render(ENGINE, work / "renders", say=say)["films"].values()):
                return False
            rendered = renders.facts_of_renders(work / "renders")
        version = json.loads((ENGINE_HOME / "package.json").read_text(encoding="utf-8"))["version"]
        pack(work / "full", REFERENCE, run_cases(ENGINE, work / "cases"), rendered, only=only,
             made={"engine": "ketara", "version": version, "date": datetime.date.today().isoformat()} if not only else None)
    return True


TEMP_PATH = re.compile(r"/[^\s\"']*pm-bench-[^\s\"']*")     # a build's own folder, another every time


def compare_film(name: str, reference: Path, candidate: Path, ssim_min: float, report: Path | None, part: str = "all",
                 allow: tuple[str, ...] = ()) -> dict[str, Any]:
    ref_refused, cand_refused = (reference / "error.txt").exists(), (candidate / "error.txt").exists()
    if ref_refused or cand_refused:
        said = [TEMP_PATH.sub("<build>", (d / "error.txt").read_text(encoding="utf-8")) if (d / "error.txt").exists() else "" for d in (reference, candidate)]
        return {"ok": ref_refused and cand_refused and said[0] == said[1], "refused": [ref_refused, cand_refused], "same_words": said[0] == said[1],
                "reference": said[0][:400], "candidate": said[1][:400]}
    if not (candidate / "document.json").exists():
        return {"ok": False, "error": "the candidate has no such film"}
    load = lambda d, f: read_json(d / f)  # noqa: E731
    document = differences(normalized(load(reference, "document.json")), normalized(load(candidate, "document.json")))
    facts = differences(normalized(load(reference, "facts.json")), normalized(load(candidate, "facts.json")))
    held = sum(count for kind, count in document["by"].items() if kind not in allow) == 0 if part != "frames" else True
    told = facts["count"] == 0 or "facts" in allow or part == "frames"
    frames, worst, pictures = [], None, True
    if part != "document":
        for ref in sorted((reference / "frames").glob("*.png")):
            frames.append({"frame": ref.stem, **frame_pair(ref, candidate / "frames" / ref.name)})
        worst = min(frames, key=lambda f: f["ssim"]) if frames else None
        pictures = bool(frames) and all(f["ssim"] >= ssim_min for f in frames)
        if report and worst and not pictures:
            sheet(reference / "frames" / f"{worst['frame']}.png", candidate / "frames" / f"{worst['frame']}.png", report / f"{name}-{worst['frame']}.png")
    return {"ok": held and told and pictures, "document": document, "facts": facts, "frames": frames, "worst": worst, "pictures": pictures}


def compare(reference: Path, candidate: Path, ssim_min: float = SSIM_MIN, report: Path | None = None, only: list[str] | None = None, say=print,
            part: str = "all", allow: tuple[str, ...] = ()) -> dict[str, Any]:
    names = sorted(p.name for p in reference.iterdir() if p.is_dir() and (not only or p.name in only))
    result: dict[str, Any] = {"reference": str(reference), "candidate": str(candidate), "ssim": ssim_min, "part": part, "allow": list(allow), "films": {}}
    say(f"{'':4} {'film':<16} {'document':>12} {'facts':>7} {'worst frame':>24}")
    for name in names:
        film = compare_film(name, reference / name, candidate / name, ssim_min, report, part, allow)
        result["films"][name] = film
        if "refused" in film:
            detail = ("both refuse" + ("" if film["same_words"] else ", in other words") if all(film["refused"])
                      else "the reference refuses it, the candidate builds it" if film["refused"][0] else "the candidate refuses it")
            say(f"{'ok  ' if film['ok'] else 'FAIL'} {name:<16} {detail}")
        elif "error" in film:
            say(f"FAIL {name:<16} {film['error']}")
        else:
            worst = film["worst"]
            by = ",".join(f"{k} {v}" for k, v in sorted(film["document"]["by"].items()))
            say(f"{'ok  ' if film['ok'] else 'FAIL'} {name:<16} {film['document']['count']:>5}/{film['document']['of']:<6} {film['facts']['count']:>7} "
                + (f"{worst['frame']} ssim {worst['ssim']:.4f} changed {worst['changed'] * 100:.2f}%" if worst else "frames not compared" if part == "document" else "no frames")
                + (f"  ({by})" if by else ""))
    result["ok"] = bool(names) and all(f["ok"] for f in result["films"].values())
    passed = sum(1 for f in result["films"].values() if f["ok"])
    say(f"{passed} of {len(names)} films equal")
    if report:
        report.mkdir(parents=True, exist_ok=True)
        (report / "report.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    return result


# ---- small cases: one run of cases.mjs per engine

CASES = HERE / "cases.mjs"
CASE_FONT = TEMPLATE / "assets" / "fonts" / "manrope" / "manrope-all-normal.woff2"
# Where in the film script a node was written: an engine may keep it, and no reader of the document uses it.
PROVENANCE = re.compile(r"\.origin(\.|$)")


def run_cases(engine: Path, work: Path) -> dict[str, dict[str, Any]]:
    """Every case of cases.mjs through one engine: ``{name: {"doc": ...} | {"error": "..."}}``."""
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    env = {"PATH": os.environ.get("PATH", ""), "HOME": os.environ.get("HOME", ""), "LANG": "en_US.UTF-8", "NO_COLOR": "1", "TMPDIR": str(work),
           "BENCH_CASES_OUT": str(work / "out"), "BENCH_ASSETS": str(CORPUS / "assets"), "BENCH_FONT": str(CASE_FONT)}
    shutil.copy2(CASES, work / "cases.mjs")
    done = subprocess.run(["node", str(engine), "build", "cases.mjs"], cwd=work, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=BUILD_TIMEOUT_S)
    out: dict[str, dict[str, Any]] = {}
    for line in done.stdout.decode(errors="replace").splitlines():
        if line.startswith("CASE "):
            _, name, rest = line.split(" ", 2)
            out[name] = json.loads(rest)
    for said in out.values():      # a build's own folder is another every time
        if "error" in said:
            said["error"] = said["error"].replace(str(work), "<work>").replace(str(work.resolve()), "<work>")
    return out


def compare_cases(reference: dict[str, dict[str, Any]], candidate: dict[str, dict[str, Any]], allow: tuple[str, ...] = ()) -> list[str]:
    """What differs between two engines' cases, one line each: a case missing, a refusal in other words or on one
    side only, a document that differs in a kind not allowed."""
    said = []
    for name, ref in reference.items():
        cand = candidate.get(name)
        if cand is None:
            said.append(f"{name}: the candidate has no such case")
        elif "error" in ref or "error" in cand:
            if ref.get("error") != cand.get("error"):
                said.append(f"{name}: the reference says {ref.get('error', '(built)')[:300]!r}, the candidate {cand.get('error', '(built)')[:300]!r}")
        else:
            found = differences(normalized(ref["doc"]), normalized(cand["doc"]), skip=PROVENANCE.search)
            if any(kind not in allow for kind in found["by"]):
                first = "; ".join(f"{d['at']}: {d['reference']} -> {d['candidate']}" for d in found["first"][:3])
                said.append(f"{name}: the documents differ ({found['by']}): {first}")
    return said


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m bench", description=__doc__.split("\n\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("list", help="the films of the corpus")
    m = sub.add_parser("make", help="build and draw every film with one engine")
    m.add_argument("--engine", type=Path, default=ENGINE, help="the engine's launcher (default: the engine the runtime uses)")
    m.add_argument("--out", type=Path, default=None, help="where to keep it (default: <data>/pure-motion-bench/reference)")
    m.add_argument("--only", nargs="+")
    c = sub.add_parser("compare", help="hold one engine's output to another's")
    c.add_argument("reference", type=Path)
    c.add_argument("candidate", type=Path)
    c.add_argument("--ssim", type=float, default=SSIM_MIN)
    c.add_argument("--report", type=Path, default=None, help="a folder for report.json and the worst frames side by side")
    c.add_argument("--only", nargs="+")
    c.add_argument("--part", choices=["all", "document", "frames"], default="all", help="what to hold the candidate to")
    c.add_argument("--allow", nargs="+", default=[], choices=["layout", "text", "animation", "other", "facts"], help="kinds of differences that pass")
    n = sub.add_parser("renew", help="make the repository's reference again with the engine as it is now")
    n.add_argument("--only", nargs="+", help="films to add or to make again (the cases are made again too); without it the whole reference, rendered files included")
    k = sub.add_parser("pack", help="a reference made by `make` as it is kept in the repository (bench/reference)")
    k.add_argument("full", type=Path)
    k.add_argument("--out", type=Path, default=REFERENCE)
    k.add_argument("--only", nargs="+", help="films to add to the reference, or to make again; the rest of it stays")
    r = sub.add_parser("render", help="build and render to files the films that are rendered (renders.py)")
    r.add_argument("--engine", type=Path, default=ENGINE)
    r.add_argument("--out", type=Path, default=None, help="where to keep them (default: <data>/pure-motion-bench/renders)")
    r.add_argument("--only", nargs="+")
    cr = sub.add_parser("compare-renders", help="hold one engine's rendered files to another's")
    cr.add_argument("reference", type=Path)
    cr.add_argument("candidate", type=Path)
    args = parser.parse_args(argv)
    if args.command in ("render", "compare-renders"):
        from bench import renders
        if args.command == "render":
            return 0 if all(f["ok"] for f in renders.render(args.engine.resolve(), (args.out or data_dir() / "renders").resolve(), args.only)["films"].values()) else 1
        return 0 if renders.compare_renders(args.reference.resolve(), args.candidate.resolve())["ok"] else 1
    if args.command == "renew":
        return 0 if renew(args.only) else 1
    if args.command == "pack":
        pack(args.full.resolve(), args.out.resolve(), only=args.only)
        return 0
    if args.command == "list":
        for name, _, spec in films():
            print(f"{name:<16} {json.dumps(spec, ensure_ascii=False) if spec else ''}")
        return 0
    if args.command == "make":
        record = make(args.engine.resolve(), (args.out or data_dir() / "reference").resolve(), args.only)
        return 0 if all(f["ok"] for f in record["films"].values()) else 1
    return 0 if compare(args.reference.resolve(), args.candidate.resolve(), args.ssim, args.report, args.only, part=args.part, allow=tuple(args.allow))["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
