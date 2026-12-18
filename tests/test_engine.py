"""The engine held by the bench to its own reference, kept in the repository (bench/reference): the documents, the
refusals and their words, the frames and the rendered files it made of the corpus. A change that changes any of
them fails here; when it is meant, `python -m bench renew` makes the reference again and its diff is read."""

import json
import shutil
import sys

import pytest

from bench import bench

OWN = bench.ENGINE
LIBRARIES = (OWN.parent / "node_modules" / "yoga-layout").is_dir()      # npm ci in engine/
NODE = shutil.which("node") is not None and shutil.which("ffprobe") is not None and LIBRARIES


@pytest.fixture(scope="module")
def own_cases(tmp_path_factory):
    return bench.run_cases(OWN, tmp_path_factory.mktemp("own-cases"))


@pytest.mark.skipif(not NODE, reason="node, ffprobe or the engine's libraries are not installed")
def test_a_film_is_built_into_a_document(tmp_path):
    record = bench.make(OWN, tmp_path, ["rects", "media", "refused-property"], say=lambda _: None)
    assert all(film["ok"] for film in record["films"].values()), record
    doc = json.loads((tmp_path / "rects" / "document.json").read_text())
    scene = doc["scenes"][0]
    assert (scene["width"], scene["height"], scene["fps"], scene["duration"]) == (1280, 720, 30, 1) and scene["background"] == {"type": "solid", "color": "#101020"}
    (clip,) = scene["tracks"][0]["clips"]
    assert clip["name"] == "boxes" and clip["kind"] == "group" and clip["frame"]["clip"] is False and len(clip["children"]) == 24
    gradient = clip["children"][1]
    assert gradient["fill"]["type"] == "gradient" and gradient["cornerRadius"]["uniform"] == 40 and gradient["transform"]["anchorX"] == 0
    assert clip["children"][-1]["blendMode"] == "luminosity" and clip["children"][5]["effects"][0]["kind"] == "drop-shadow"
    # a file is an asset by its content, and the film's sound stands on a track of its own
    media = json.loads((tmp_path / "media" / "document.json").read_text())
    kinds = sorted(asset["kind"] for asset in media["assets"])
    assert kinds == ["audio", "image", "image", "video"] and all(asset["uri"].startswith("fs:media/") for asset in media["assets"])
    assert [[c["kind"] for c in track["clips"]] for track in media["scenes"][0]["tracks"]] == [["audio"], ["group"]]
    assert "must be animatable: positionX, positionY" in (tmp_path / "refused-property" / "error.txt").read_text()
    # a frame is the scene drawn: its ground, and the first box of the film in its own colour where it was put
    from PIL import Image
    frame = Image.open(tmp_path / "rects" / "frames" / "000.png").convert("RGB")
    assert frame.size == (1280, 720) and frame.getpixel((2, 2)) == (16, 16, 32)
    assert len(frame.getcolors(1 << 20)) > 500      # two dozen boxes, gradients and shadows, not one colour
    video = Image.open(tmp_path / "media" / "frames" / "002.png").convert("RGB")
    assert len(video.crop((340, 380, 766, 620)).getcolors(1 << 20)) > 1000       # a frame of the video file


@pytest.mark.skipif(not NODE, reason="node, ffprobe or the engine's libraries are not installed")
def test_mistakes_are_refused_by_name_and_what_is_right_is_built(own_cases):
    assert len(own_cases) >= 130
    refused = {name for name, said in own_cases.items() if "error" in said}
    assert refused == {name for name in own_cases if name.startswith("bad-")}, sorted(refused ^ {name for name in own_cases if name.startswith("bad-")})
    said = {name: own_cases[name]["error"] for name in refused}
    assert said["bad-anim-easing"] == 'compose: "easing" must be one of linear, house, ease-out, ease-in, ease-in-out, smooth, hold, bounce, or [x1, y1, x2, y2] — got "swing"'
    assert "tracks stack, so animate offsetX instead" not in said["bad-frame-anim"] and "is not a frame animation" in said["bad-frame-anim"]
    assert said["bad-icon"].startswith('icon "downlod" is not in the lucide-static catalog — closest: download')
    assert "spring has not settled" not in said["bad-motion-long"] and "must fit" in said["bad-motion-long"]
    # a frame's motion on a text is answered with the whole shape of a text's, not one field at a time (the harness's bench)
    assert "is a frame's motion (enter, exit) on a text" in said["bad-text-motion-enter"] and 'by: "word"' in said["bad-text-motion-enter"]
    assert "an easing object (overshoot, spring, steps) is for a frame's enter" in said["bad-text-motion-easing"]
    camera = own_cases["ok-camera"]["doc"]["scenes"][0]["tracks"][0]["clips"][0]["children"]
    assert [c["name"] for c in camera] == ["Rect @z 0", "Rect @z 500"] and [t["property"] for t in camera[0]["animations"]] == ["offsetX", "offsetY", "scale"]
    assert len(camera[0]["animations"][0]["keyframes"]) == 13      # two stretches of six keys and the first


@pytest.mark.skipif(not NODE, reason="node, ffprobe or the engine's libraries are not installed")
def test_every_case_comes_out_as_the_reference_has_it(own_cases):
    reference = bench.read_json(bench.REFERENCE / "cases.json")
    assert set(reference) == set(own_cases) and sum("error" in said for said in reference.values()) == 124
    assert bench.compare_cases(reference, own_cases) == []


@pytest.mark.skipif(not NODE, reason="node, ffprobe or the engine's libraries are not installed")
def test_the_corpus_comes_out_as_the_reference_has_it(tmp_path):
    kept = {name for name, _, _ in bench.films()}
    assert kept == {p.name for p in bench.REFERENCE.iterdir() if p.is_dir()}, "a film of the corpus has no reference: python -m bench renew --only <film>"
    said = []
    bench.make(OWN, tmp_path / "own", say=said.append)
    result = bench.compare(bench.REFERENCE, tmp_path / "own", say=said.append)
    # A shader's noise comes from `sin`, which every graphics card rounds its own way: the streaks of `moves` and the
    # grain of `looks` stand elsewhere on another card than the reference's (a Mac in a virtual machine is one), the
    # same look. Their documents are held to the last field all the same.
    theirs = {"moves", "looks"}
    if sys.platform != "darwin":
        # The reference was made on a Mac: a text with no font file is drawn with the machine's own fonts.
        result["films"].pop("text-plain")
    assert all(film["ok"] for name, film in result["films"].items() if name not in theirs), [line for line in said if line.startswith("FAIL")]
    refused = {name for name, film in result["films"].items() if "refused" in film}
    assert refused == {name for name in result["films"] if name.startswith("refused-")}
    for name, film in result["films"].items():
        if name in refused:
            assert film["same_words"], (name, film["reference"], film["candidate"])
            continue
        # the document is the same to the last field: the sizes a layout gives and the lines a text breaks into, too
        assert film["document"]["count"] == 0 and film["facts"]["count"] == 0, (name, film["document"]["first"][:3])
        assert name in theirs or (film["pictures"] and film["worst"]["ssim"] >= bench.SSIM_MIN), (name, film["worst"])
        assert film["worst"]["ssim"] > 0.8, (name, film["worst"])       # another card's noise, never another picture
    # the reference is this engine's own, and the record says which version made it
    made = bench.read_json(bench.REFERENCE / "bench.json")["made"]
    assert made["engine"] == "ketara" and made["version"] == json.loads((OWN.parent / "package.json").read_text())["version"]


@pytest.mark.skipif(not NODE or shutil.which("ffmpeg") is None, reason="node, ffmpeg or the engine's libraries are not installed")
def test_a_film_is_rendered_to_a_file_with_its_sound(tmp_path):
    from bench import renders
    record = renders.render(OWN, tmp_path, ["media"], say=lambda _: None)
    film = record["films"]["media"]
    assert film["ok"], (tmp_path / "media" / "error.txt").read_text() if (tmp_path / "media" / "error.txt").exists() else film
    done = film["files"]["final"]
    # it says how far it is window by window, as whoever started the render reads it, and leaves no part of its work behind
    assert (done["steps"], done["of"]) == (renders.WINDOWS, renders.WINDOWS) and done["left"] in ([], ["parts"])
    facts = renders.file_facts(tmp_path / "media" / "final.mp4")
    assert facts["video"] == {"codec_name": "h264", "profile": "High", "width": 1280, "height": 720, "pix_fmt": "yuv420p", "r_frame_rate": "30/1", "nb_read_frames": "60",
                              "color_range": "tv", "color_space": "bt709", "color_primaries": "bt709", "color_transfer": "bt709"}
    assert facts["audio"]["codec_name"] == "aac" and facts["audio"]["sample_rate"] == "48000" and facts["audio"]["channels"] == 2
    heard = renders.sound(tmp_path / "media" / "final.mp4")
    assert abs(len(heard) / 2 / 48000 - 2) < 0.05 and float(abs(heard).max()) > 0.01      # two seconds, and not silence


@pytest.mark.skipif(not NODE or shutil.which("ffmpeg") is None, reason="node, ffmpeg or the engine's libraries are not installed")
def test_rendered_files_are_what_the_reference_says_and_the_same_twice(tmp_path):
    from bench import renders
    said = []
    for out in (tmp_path / "one", tmp_path / "two"):
        record = renders.render(OWN, out, say=said.append)
        assert all(film["ok"] for film in record["films"].values()), said
    # what every file is: codec, profile, size, rate, pixel format, colour tags, frames, the sound's format
    facts = renders.facts_of_renders(tmp_path / "one")
    assert facts == bench.read_json(bench.REFERENCE / "renders.json")
    assert facts["media/ten-hevc"]["video"]["pix_fmt"] == "yuv420p10le" and facts["media/ten-av1"]["video"]["codec_name"] == "av1"
    # At 10 bits the videos never pass the 8-bit canvas: ffmpeg places them. A window with no video falls back to it.
    fell = {name: film["files"]["ten-hevc"]["fell_back"] for name, film in record["films"].items() if "ten-hevc" in film["files"]}
    assert fell == {"effects": renders.WINDOWS, "media": 0, "video-moves": 0}, fell
    # and a render is the same picture and the same sound every time it is made
    result = renders.compare_renders(tmp_path / "one", tmp_path / "two", say=said.append)
    assert result["ok"] and len(result["films"]) == 10, said
    for name, film in result["films"].items():
        assert film["frames"]["worst"] > 0.999 and ("sound" not in film or film["sound"]["off"] == 0), (name, film)


SHARP_FILM = """export default async (ctx) => {
  const { rect, frame } = ctx;
  const p = await ctx.project({ size: "400x100", fps: 30, background: "#000000" });
  const still = (property, value) => ({ property, keyframes: [{ at: 0, value }, { at: 0.01, value }] });
  p.compose(frame({ x: 0, y: 0, width: 400, height: 100, layout: "none" }, [
    // a bar blurred 5 px of the film
    frame({ x: 50, y: 25, width: 50, height: 50, layout: "none", animate: [still("blur", 5)] }, [rect({ x: 0, y: 0, width: 50, height: 50, fill: "#ffffff" })]),
    // a disc carrying a shader, drawn eight times its box
    frame({ x: 290, y: 40, width: 20, height: 20, layout: "none", origin: "center", effects: [{ kind: "grain", params: { amount: 0 } }], animate: [still("scale", 4)] },
      [rect({ x: 0, y: 0, width: 20, height: 20, fill: "#ffffff", radius: 10 })]),
  ]), { at: 0, dur: 1 });
};
"""


@pytest.mark.skipif(not NODE or shutil.which("ffmpeg") is None, reason="node, ffmpeg or the engine's libraries are not installed")
def test_a_film_is_drawn_at_the_density_it_is_shown_at(tmp_path):
    """A shader's picture is painted at the size the frame shows it, not at its box's, and `--scale 2` draws the film
    twice its size with every length of it, a blur's too."""
    import subprocess
    import numpy as np
    from PIL import Image
    (tmp_path / "film").mkdir()
    (tmp_path / "film" / "film.js").write_text(SHARP_FILM)
    root = OWN.parent.parent
    subprocess.run(["node", str(root / "runner" / "build.mjs"), str(tmp_path / "film"), "--project", str(tmp_path / "p")], check=True, capture_output=True)

    def frame(scale):
        out = tmp_path / f"x{scale}.mp4"
        subprocess.run(["node", str(OWN), "render", str(tmp_path / "p"), "--out", str(out), "--range", "0.5:0.6", "--scale", str(scale), "--workers", "1"], check=True, capture_output=True)
        png = tmp_path / f"x{scale}.png"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(out), "-frames:v", "1", str(png)], check=True)
        return np.asarray(Image.open(png).convert("L")).astype(int)

    one, two = frame(1), frame(2)
    assert one.shape == (100, 400) and two.shape == (200, 800)

    def soft(row):
        return int(((row > 25) & (row < 230)).sum())

    # the blur is as wide in the film at both sizes: twice the pixels at twice the size
    assert abs(soft(two[100, :400]) - 2 * soft(one[50, :200])) <= 4, (soft(one[50, :200]), soft(two[100, :400]))
    # the disc's edge, crossed slantwise, is a pixel or two at both sizes, never a box of 20 stretched to 80 (12 then)
    assert soft(one[30, 200:]) <= 4 and soft(two[60, 400:]) <= 6, (soft(one[30, 200:]), soft(two[60, 400:]))
