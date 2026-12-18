# Ketara

<p align="center">
  <a href="https://breslavsky.github.io/ketara/#reel"><img src="docs/media/reel.webp" width="720" alt="The showreel of Ketara"></a>
  <br>
  <sub>The showreel: 73 seconds cut on the hits of its track, footage, shaders, chrome type and 3D, every frame drawn by Ketara from <a href="examples/reel/film.js">one script</a>. <a href="https://breslavsky.github.io/ketara/#reel">Watch it with sound</a>, or <a href="https://github.com/breslavsky/ketara/releases/tag/v0.1.0">in 4K</a>.</sub>
</p>

A motion-graphics engine. A film is one script of native nodes (frames, text, shapes, paths, pictures, video) with
its timing and animation as data; Ketara compiles it and draws every frame with Skia from Node. There is no browser
in it and no page: a ten-second film in 1080p renders in a few seconds on a laptop.

It is the engine of [Motion Fab](https://motionfab.app)'s Pure Motion template, where an AI agent writes the film script. This repository
holds everything that decides what such a film looks like, so a clone draws the same pictures:

| Folder | What |
| --- | --- |
| `engine/` | The engine: `engine.mjs build <script>` compiles a film script into a project, `render <project> --out file.mp4` renders it, `review <project>` looks at its frames for texts nobody can read. JavaScript on open libraries pinned in its `package.json` (Skia, Yoga, HarfBuzz, OpenGL ES) and on `ffmpeg`. |
| `kit/` | The kit a film is composed from, so that it is not hand-built: `kit.js` (text that rises or is typed, cards laid out by the engine, pills, sliders, a pointer that clicks, one box morphing into the next, shapes and line icons that turn into one another, looks) and `fx.js` (what carries a film from scene to scene). |
| `runner/film.mjs` | How Motion Fab builds a film script: it decides where the project goes and which frames are drawn, measures what the layout placed so a pointer can aim at a button, mends plain slips of timing, and refuses a film whose text cannot be read where it stands. |
| `bench/` | What holds all of the above: a corpus of films, small cases (mostly mistakes, held by the words of their refusals), rendered files, and the reference they are compared with. |
| `tests/` | The bench as tests. |

## Examples

Each is a film of the bench, drawn by this engine; a click opens its script. More on [the page](https://breslavsky.github.io/ketara/).

<table>
  <tr>
    <td width="50%"><a href="bench/project/film.js"><img src="docs/media/starter.webp" alt="starter"></a><br><sub>The starting film: one window under one camera, typed words, chips the engine lays out in a row, steps that tick off, a count, all on the beats of a 122 BPM track. <a href="bench/project/film.js"><code>film.js</code></a></sub></td>
    <td width="50%"><a href="bench/corpus/moves.js"><img src="docs/media/moves.webp" alt="moves"></a><br><sub>The moves of <code>kit/fx.js</code>: an echo, a whip, a glitch, a bar that becomes the next ground, chrome type cut in two, a side camera, shards. <a href="bench/corpus/moves.js"><code>moves.js</code></a></sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="bench/corpus/kit-shapes.js"><img src="docs/media/kit-shapes.webp" alt="kit-shapes"></a><br><sub>A shape that turns into the next, and a cloud of dots that goes from form to form. <a href="bench/corpus/kit-shapes.js"><code>kit-shapes.js</code></a></sub></td>
    <td width="50%"><a href="bench/corpus/counts.js"><img src="docs/media/counts.webp" alt="counts"></a><br><sub>Films drawn from numbers: a count with its thousands parted, a line that draws itself, a scene that opens through an iris. <a href="bench/corpus/counts.js"><code>counts.js</code></a></sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="bench/corpus/morphs.js"><img src="docs/media/morphs.webp" alt="morphs"></a><br><sub>One path into another whose commands are not the same: a star into a circle, a circle into a ring, a tick into a cross. <a href="bench/corpus/morphs.js"><code>morphs.js</code></a></sub></td>
    <td width="50%"><a href="bench/corpus/languages.js"><img src="docs/media/languages.webp" alt="languages"></a><br><sub>Russian, German, French and Spanish, and Arabic set from the right, with a Latin name inside a line. <a href="bench/corpus/languages.js"><code>languages.js</code></a></sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="bench/corpus/text-motion.js"><img src="docs/media/text-motion.webp" alt="text-motion"></a><br><sub>A text that comes in by its letters, its words and its lines. <a href="bench/corpus/text-motion.js"><code>text-motion.js</code></a></sub></td>
    <td width="50%"><a href="bench/corpus/kit-ui.js"><img src="docs/media/kit-ui.webp" alt="kit-ui"></a><br><sub>An interface laid out by the engine: the pointer drags the slider and clicks the button where the layout put them. <a href="bench/corpus/kit-ui.js"><code>kit-ui.js</code></a></sub></td>
  </tr>
</table>

## Compared with Remotion and HyperFrames

All three make a video from code. Remotion and HyperFrames draw each frame in a headless Chrome; Ketara has no
browser in it.

| | Ketara | HyperFrames | Remotion |
| --- | --- | --- | --- |
| A film is | one JavaScript script of native nodes, its timing and animation as data | an HTML page: CSS, and GSAP or another animation it can seek | React components that draw the frame `useCurrentFrame()` gives |
| Frames are drawn by | Skia, from Node | headless Chrome, one seeked and captured frame at a time | headless Chrome, one captured frame at a time |
| Layout and text | Yoga (flexbox) and HarfBuzz, measured before a frame is drawn | the browser's | the browser's |
| What it can show | its own nodes: text, shapes, paths, pictures, video, GLSL shaders | whatever a page can: the DOM, Three.js, Lottie, canvas | whatever a page can, through React |
| Before the render | the runner refuses a text out of the frame or out of its card, a motion longer than its node's life, a click beside its button; `review` reads the built frames for text that cannot be read | a check of the page | TypeScript's types |
| Licence | MIT | Apache-2.0 | its own: free for individuals and teams of up to three, a paid company licence beyond |
| One film, ten seconds at 1080p, on an Apple M4 Pro | **3.8 s, 1.6 GB** | 10.9 s, 4.0 GB | not measured |

The last row is [the race](docs/race/): the same film written for each, three rounds, with its files and commands.
Pick a browser engine for a film made of web things (a page's own DOM, a JavaScript library that draws in a canvas);
pick Ketara for motion graphics that must render fast, on a server with no browser, and the same every time.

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
