# Ketara

A motion-graphics engine. A film is one script of native nodes (frames, text, shapes, paths, pictures, video) with
its timing and animation as data; Ketara compiles it and draws every frame with Skia from Node. There is no browser
in it and no page: a ten-second film in 1080p renders in a few seconds on a laptop.

It is the engine of Motion Fab's Pure Motion template, where an AI agent writes the film script. This repository
holds everything that decides what such a film looks like, so a clone draws the same pictures:

| Folder | What |
| --- | --- |
| `engine/` | The engine: `engine.mjs build <script>` compiles a film script into a project, `render <project> --out file.mp4` renders it, `review <project>` looks at its frames for texts nobody can read. JavaScript on open libraries pinned in its `package.json` (Skia, Yoga, HarfBuzz, OpenGL ES) and on `ffmpeg`. |
| `kit/` | The kit a film is composed from, so that it is not hand-built: `kit.js` (text that rises or is typed, cards laid out by the engine, pills, sliders, a pointer that clicks, one box morphing into the next, shapes and line icons that turn into one another, looks) and `fx.js` (what carries a film from scene to scene). |
| `runner/film.mjs` | How Motion Fab builds a film script: it decides where the project goes and which frames are drawn, measures what the layout placed so a pointer can aim at a button, mends plain slips of timing, and refuses a film whose text cannot be read where it stands. |
| `bench/` | What holds all of the above: a corpus of films, small cases (mostly mistakes, held by the words of their refusals), rendered files, and the reference they are compared with. |
| `tests/` | The bench as tests. |

## Run it

Node 24, `ffmpeg` and `ffprobe` on the path.

```bash
(cd engine && npm ci)
node runner/build.mjs bench/project --project /tmp/ketara-film --frames 1,5       # builds bench/project/film.js, draws two frames
node engine/engine.mjs render /tmp/ketara-film --out renders/film.mp4              # /tmp/ketara-film/renders/film.mp4
node engine/engine.mjs review /tmp/ketara-film                                     # what a viewer would trip over
```

`bench/project/` is a film's folder as the runner expects it: `film.js`, the kit as `lib/`, fonts in
`assets/fonts/` with `fonts.json` (what each file holds and how wide its characters are, which the kit measures
text by). Write your own `film.js` there, or copy the folder.

A film script without the runner is built directly: `node engine/engine.mjs build my-film.mjs`, where the script's
`project({ dir })` says where the project goes.

## The same results

The reference in `bench/reference/` is what this engine made of the corpus: every film's document, the facts of
its build, its frames, the words of every refusal, the facts of its rendered files.

Python 3.12 or newer for the bench (its packages are pinned in `requirements-dev.txt`).

```bash
python3.12 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pytest -q tests                  # about three minutes
.venv/bin/python -m bench make --out /tmp/ketara-bench && .venv/bin/python -m bench compare bench/reference /tmp/ketara-bench
```

The reference was made on an Apple silicon Mac. On the same kind of machine a clone equals it to the byte of every
document and to the pixel of every frame. On another machine three things are the machine's own, and the tests know
them: a text set in no font file is drawn with the fonts the machine has (`text-plain`); a shader's noise comes from
`sin`, which every graphics card rounds its own way, so the grain of `looks` and the streaks of `moves` stand
elsewhere with the same look; and on Linux the shaders need `libgles2`, `libegl1` and a driver (Mesa's, or a card's).

When a change of the engine is meant to change a document, a frame or a refusal's words, the reference is made again
and its diff is read like code: `python -m bench renew` (`--only <film>` for one).

## Colour and files

A render is H.264 at 8 bits in BT.709. `--depth 10` writes HEVC or AV1 at 10 bits, where the film's videos never
pass the 8-bit canvas. `--hdr hlg` writes real HDR (HLG, BT.2020): an HDR video keeps its light and what is painted
stands at the reference white. `--accel gpu` has the machine's own encoder write the file (VideoToolbox, NVENC).
`--scale 2` draws a film laid out at 1920x1080 as 3840x2160: every length grows with it, a blur and a shadow too,
and nothing is drawn small and stretched. A shader's picture is always painted at the size the frame shows it, so a
node with a shader stays sharp under a zoom.

## Licence

MIT. What was taken from elsewhere, with its licence, is in `engine/SOURCE.json`; the fonts of `bench/project` are
under the SIL Open Font License, each with its `OFL.txt`.
