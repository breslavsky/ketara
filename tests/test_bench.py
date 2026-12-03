"""The bench the engine is held by (bench/): what it calls equal and what it calls different, and, where the
engine is installed, that the engine equals itself."""

import json
import shutil
from pathlib import Path

import pytest

from bench import bench

ENGINE_HERE = (bench.ENGINE_HOME / "node_modules" / "yoga-layout").is_dir() and shutil.which("node") is not None and shutil.which("ffprobe") is not None


def test_every_film_of_the_corpus_says_what_it_is_for():
    found = bench.films()
    assert len(found) >= 20
    for name, path, spec in found:
        lines = path.read_text(encoding="utf-8").splitlines()
        said = lines[1] if lines[0].startswith("// bench") else lines[0]
        assert said.startswith("// ") and len(said) > 20, name
        assert set(spec) <= {"fonts", "times", "film", "refused"}, name
        if spec.get("film"):
            assert (bench.ROOT / spec["film"]).is_file(), name
    names = {name for name, _, _ in found}
    # what the plan's stages are measured on: the document, layout, text in other scripts, animation, effects, media
    assert {"starter", "layout", "text", "text-plain", "languages", "keyframes", "frame-motion", "effects", "effects-ready", "media", "video-moves", "kit-ui", "moves", "refused-script"} <= names


def test_two_builds_of_one_film_are_the_same_document():
    one = {"id": "11db2f5f-749e-4f66-8041-4c737f3f07e6", "createdAt": 1, "clips": [
        {"id": "8f82c6e1-ab0a-4f77-bc50-4038619c8edb", "assetId": "35b6806a-70b7-2247-4aee-f7341f209dd1", "x": 0.30000000000000004}],
        "assets": [{"id": "35b6806a-70b7-2247-4aee-f7341f209dd1"}]}
    other = json.loads(json.dumps(one).replace("11db2f5f", "aaaaaaaa").replace("8f82c6e1", "bbbbbbbb").replace("35b6806a", "cccccccc").replace("0.30000000000000004", "0.3"))
    other["createdAt"] = 2
    assert bench.normalized(one) == bench.normalized(other)
    # a clip that names another asset is another document, whatever the ids are
    other["clips"][0]["assetId"] = "dddddddd-70b7-2247-4aee-f7341f209dd1"
    assert bench.normalized(one) != bench.normalized(other)


def test_a_difference_says_where_it_is_and_of_what_kind():
    def doc(x, size, easing):
        return {"scenes": [{"tracks": [{"clips": [{"name": "promise", "transform": {"x": x}, "children": [
            {"name": "Your idea,", "fontSize": size, "animations": [{"keyframes": [{"easing": easing}]}]}]}]}]}]}
    same = bench.differences(doc(960, 170, "house"), doc(960, 170, "house"))
    assert same["count"] == 0 and same["of"] == 5      # every leaf, the names too
    found = bench.differences(doc(960, 170, "house"), doc(900, 160, "linear"))
    assert found["count"] == 3 and found["by"] == {"layout": 1, "text": 1, "animation": 1}
    where = {d["at"]: (d["reference"], d["candidate"]) for d in found["first"]}
    assert where["scenes[0].tracks[0].clips[0](promise).transform.x"] == (960, 900)
    assert where["scenes[0].tracks[0].clips[0](promise).children[0](Your idea,).fontSize"] == (170, 160)
    missing = bench.differences({"a": 1, "b": 2}, {"a": 1, "c": 3})
    assert missing["count"] == 2 and {d["candidate"] for d in missing["first"]} == {"(missing)", 3}


def test_frames_are_spread_over_a_film_on_its_own_frames():
    times = bench.default_times(9, 30)
    assert times[0] == 0 and times[-1] == round(9 - 1 / 30, 4) and len(times) == 12
    assert all(abs(t * 30 - round(t * 30)) < 5e-3 for t in times)
    assert bench.default_times(0.2, 30) == [0, round(5 / 30, 4)]


def _reference(root: Path, name: str, shade: int, x: int = 100) -> Path:
    import cv2
    import numpy as np
    film = root / name
    (film / "frames").mkdir(parents=True)
    picture = np.full((180, 320, 3), 16, np.uint8)
    cv2.rectangle(picture, (x, 40), (x + 120, 140), (shade, shade, shade), -1)
    cv2.putText(picture, "film", (20, 170), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (233, 23, 125), 2)
    cv2.imwrite(str(film / "frames" / "000.png"), picture)
    (film / "document.json").write_text(json.dumps({"scenes": [{"tracks": [{"clips": [{"name": "a", "transform": {"x": x}}]}]}]}))
    (film / "facts.json").write_text(json.dumps({"duration": 1, "fps": 30}))
    return film


def test_a_picture_that_moved_fails_and_one_a_shade_off_passes(tmp_path):
    _reference(tmp_path / "ref", "film", 200)
    _reference(tmp_path / "same", "film", 200)
    _reference(tmp_path / "shade", "film", 203)             # another rasterizer's rounding
    _reference(tmp_path / "moved", "film", 200, x=160)      # the box in another place
    said = []
    same = bench.compare(tmp_path / "ref", tmp_path / "same", say=said.append)
    assert same["ok"] and same["films"]["film"]["worst"]["ssim"] == 1.0
    shade = bench.compare(tmp_path / "ref", tmp_path / "shade", say=said.append)
    assert shade["ok"] and shade["films"]["film"]["worst"]["changed"] == 0
    moved = bench.compare(tmp_path / "ref", tmp_path / "moved", report=tmp_path / "report", say=said.append)
    film = moved["films"]["film"]
    assert not moved["ok"] and not film["pictures"] and film["worst"]["ssim"] < bench.SSIM_MIN and film["worst"]["changed"] > 0.05
    assert film["document"]["by"] == {"layout": 1}
    assert (tmp_path / "report" / "film-000.png").exists() and json.loads((tmp_path / "report" / "report.json").read_text())["ok"] is False
    assert any(line.startswith("FAIL film") for line in said)


def test_a_refused_film_must_be_refused_by_both_in_the_same_words(tmp_path):
    def refusal(side: str, words: str) -> Path:
        (tmp_path / side / "film").mkdir(parents=True)
        (tmp_path / side / "film" / "error.txt").write_text(words)
        return tmp_path / side
    quiet = {"say": lambda _: None}
    ref = refusal("ref", "Error: compose: \"width\" a positive number — got 0")
    assert bench.compare(ref, refusal("same", "Error: compose: \"width\" a positive number — got 0"), **quiet)["ok"]
    other = bench.compare(ref, refusal("other", "Error: the width is wrong"), **quiet)
    assert not other["ok"] and other["films"]["film"]["refused"] == [True, True] and other["films"]["film"]["same_words"] is False
    # a build's own folder is another every time and is no difference
    a = refusal("a", "Error: not a file: /tmp/x/pm-bench-film-abc123/src/assets/logo.png")
    assert bench.compare(a, refusal("b", "Error: not a file: /var/y/pm-bench-film-zzz999/src/assets/logo.png"), **quiet)["ok"]
    _reference(tmp_path / "built", "film", 200)
    assert not bench.compare(ref, tmp_path / "built", **quiet)["ok"]
    (tmp_path / "empty").mkdir()
    _reference(tmp_path / "ref2", "film", 200)
    assert not bench.compare(tmp_path / "ref2", tmp_path / "empty", **quiet)["ok"]      # a film the candidate never made


def test_an_engine_built_in_stages_is_held_to_the_part_it_has(tmp_path):
    _reference(tmp_path / "ref", "film", 200)
    _reference(tmp_path / "moved", "film", 200, x=160)      # another place and another picture
    quiet = {"say": lambda _: None}
    assert not bench.compare(tmp_path / "ref", tmp_path / "moved", part="document", **quiet)["ok"]
    document = bench.compare(tmp_path / "ref", tmp_path / "moved", part="document", allow=("layout",), **quiet)
    assert document["ok"] and document["films"]["film"]["frames"] == [] and document["films"]["film"]["document"]["by"] == {"layout": 1}
    assert not bench.compare(tmp_path / "ref", tmp_path / "moved", allow=("layout",), **quiet)["ok"]          # the frames still differ
    facts = tmp_path / "moved" / "film" / "facts.json"
    facts.write_text(json.dumps({"duration": 2, "fps": 30}))
    assert not bench.compare(tmp_path / "ref", tmp_path / "moved", part="document", allow=("layout",), **quiet)["ok"]
    assert bench.compare(tmp_path / "ref", tmp_path / "moved", part="document", allow=("layout", "facts"), **quiet)["ok"]


def test_small_cases_are_compared_by_what_they_say_and_what_they_build():
    def doc(x, line=None):
        clip = {"name": "a", "transform": {"x": x}, "opacity": 1}
        if line:
            clip["origin"] = {"file": "film.js", "line": line}
        return {"doc": {"scenes": [{"tracks": [{"clips": [clip]}]}]}}
    reference = {"ok": doc(10, line=4), "moved": doc(10), "bad": {"error": "compose: \"width\" a positive number — got 0"}, "gone": doc(1), "built": doc(1)}
    same = {"ok": doc(10), "moved": doc(10), "bad": {"error": "compose: \"width\" a positive number — got 0"}, "gone": doc(1), "built": doc(1)}
    assert bench.compare_cases(reference, same) == []          # where a node was written is no difference
    other = {"ok": doc(10), "moved": doc(40), "bad": {"error": "the width is wrong"}, "built": {"error": "refused"}}
    said = bench.compare_cases(reference, other)
    assert [line.split(":")[0] for line in said] == ["moved", "bad", "gone", "built"]
    assert "transform.x: 10 -> 40" in said[0] and "'(built)'" in said[3]
    assert [line.split(":")[0] for line in bench.compare_cases(reference, other, allow=("layout",))] == ["bad", "gone", "built"]


@pytest.mark.skipif(not ENGINE_HERE, reason="the Pure Motion engine is not installed")
def test_the_engine_equals_itself_and_a_changed_document_is_found(tmp_path):
    only = ["rects", "paths", "refused-script"]
    said = []
    for side in ("one", "two"):
        record = bench.make(bench.ENGINE, tmp_path / side, only, say=said.append)
        assert all(film["ok"] for film in record["films"].values()), said
    assert (tmp_path / "one" / "refused-script" / "error.txt").read_text().startswith("Error: the text")
    assert len(list((tmp_path / "one" / "paths" / "frames").glob("*.png"))) == 5
    assert bench.compare(tmp_path / "one", tmp_path / "two", say=said.append)["ok"]
    document = tmp_path / "two" / "rects" / "document.json"
    changed = json.loads(document.read_text())
    changed["scenes"][0]["tracks"][-1]["clips"][0]["children"][0]["size"]["width"] += 10
    document.write_text(json.dumps(changed))
    result = bench.compare(tmp_path / "one", tmp_path / "two", say=said.append)
    assert not result["ok"] and result["films"]["rects"]["document"]["by"] == {"layout": 1} and result["films"]["paths"]["ok"]


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg is not installed")
def test_two_rendered_files_are_held_by_their_facts_their_frames_and_their_sound(tmp_path):
    import subprocess

    from bench import renders

    def film(name: str, picture: str, tone: int, seconds: float = 1.0) -> Path:
        out = tmp_path / name
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"{picture}=size=320x180:rate=30", "-f", "lavfi", "-i", f"sine=frequency={tone}:sample_rate=48000", "-t", str(seconds),
                        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ac", "2", "-y", str(out)], check=True)
        return out
    one = film("one.mp4", "testsrc", 440)
    same = renders.compare_file(one, film("same.mp4", "testsrc", 440))
    assert same["ok"] and same["frames"]["compared"] == 10 and same["frames"]["worst"] == 1.0 and same["sound"]["off"] == 0
    assert same["facts"]["reference"]["video"]["nb_read_frames"] == "30" and same["facts"]["reference"]["audio"]["codec_name"] == "aac"
    picture = renders.compare_file(one, film("picture.mp4", "testsrc2", 440))
    assert not picture["ok"] and picture["frames"]["worst"] < bench.SSIM_MIN and picture["sound"]["off"] == 0
    sound = renders.compare_file(one, film("sound.mp4", "testsrc", 660))
    assert not sound["ok"] and sound["frames"]["worst"] == 1.0 and sound["sound"]["off"] > 1
    longer = renders.compare_file(one, film("longer.mp4", "testsrc", 440, 1.5))
    assert not longer["ok"] and not longer["facts"]["same"] and not longer["frames"]["same_length"]


def test_a_reference_is_packed_small_and_read_back(tmp_path):
    import cv2
    import numpy as np
    full = tmp_path / "full"
    _reference(full, "film", 200)
    wide = np.full((1080, 1920, 3), 16, np.uint8)
    cv2.rectangle(wide, (600, 240), (1320, 840), (200, 200, 200), -1)
    cv2.imwrite(str(full / "film" / "frames" / "000.png"), wide)
    (full / "bad").mkdir()
    (full / "bad" / "error.txt").write_text("Error: not a file: /tmp/x/pm-bench-bad-abc/src/a.png")
    (full / "bench.json").write_text(json.dumps({"engine": "/somewhere/engine.mjs", "films": {"film": {"ok": True, "times": [0.0], "duration": 1, "seconds": 3}, "bad": {"ok": True, "refused": True}}}))
    bench.pack(full, tmp_path / "packed", {"ok": {"doc": {"scenes": []}}, "bad": {"error": "wrong"}}, {"film/final": {"video": {"codec_name": "h264"}}})
    packed = tmp_path / "packed"
    assert cv2.imread(str(packed / "film" / "frames" / "000.png")).shape[:2] == (360, 640)          # a third of its size
    assert bench.read_json(packed / "film" / "document.json") == bench.normalized(json.loads((full / "film" / "document.json").read_text()))
    assert (packed / "bad" / "error.txt").read_text() == "Error: not a file: <build>" and not (packed / "bad" / "frames").exists()
    record = bench.read_json(packed / "bench.json")
    assert record["films"]["film"] == {"ok": True, "times": [0.0], "duration": 1} and record["made"] == {}      # no engine's path, no timing
    assert bench.read_json(packed / "cases.json") == {"bad": {"error": "wrong"}, "ok": {"doc": {"scenes": []}}}
    # a candidate's whole frame is held to the small one; a film made again keeps the rest, and the record says what made it
    quiet = {"say": lambda _: None}
    assert bench.compare(packed, full, only=["film"], **quiet)["ok"]
    cv2.imwrite(str(full / "film" / "frames" / "000.png"), np.full((1080, 1920, 3), 90, np.uint8))
    assert not bench.compare(packed, full, only=["film"], **quiet)["films"]["film"]["pictures"]
    bench.pack(full, packed, only=["film"], made={"engine": "ours", "version": "1.0.0"})
    assert bench.compare(packed, full, only=["film"], **quiet)["ok"] and (packed / "bad" / "error.txt").exists()
    assert bench.read_json(packed / "bench.json")["made"] == {"engine": "ours", "version": "1.0.0"}
