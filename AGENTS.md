# Ketara for agents

Ketara makes a video from one JavaScript file. You write `film.js` (native nodes: frames, text, shapes, paths,
pictures, video, with their timing and animation as data), the runner builds and checks it, the engine draws every
frame with Skia and encodes the file with ffmpeg. No browser, no page, no GPU needed. Everything below runs from a
shell; nothing asks a question.

## Install

Needs Node 24, and `ffmpeg` and `ffprobe` on the path. On Linux the shaders also need `libgles2` and `libegl1`.

```bash
git clone https://github.com/breslavsky/ketara && cd ketara
(cd engine && npm ci)
node --version && ffmpeg -version | head -1      # check both before going on
```

## Make a film

```bash
cp -RL bench/project my-film          # a film's folder: film.js, the kit as lib/, fonts and a sound in assets/
# write my-film/film.js (docs/KIT.md is everything it is made of)
node runner/build.mjs my-film --project /tmp/my-film --frames 1,4,8     # build, check, draw those seconds
node engine/engine.mjs render /tmp/my-film --out /tmp/my-film/film.mp4  # the file, with its sound
node engine/engine.mjs review /tmp/my-film                              # what a viewer would trip over
```

`-L` matters: `lib/` in `bench/project` is a link to `kit/`, and a copy of the link points nowhere.

What the build prints, line by line:

- `HARNESS {...}`: the film built. Its length, size, every text with its size and every moment (what lands when).
- `FRAME {"at":1,"out":"renders/frame-000.png","diagnostics":[...]}`: a frame drawn into `<project>/renders/`. Look
  at these pictures: they are the film.
- `LATE {...}` and `Error: ...`, exit code 1: the film is refused. The words say which node, by how much and what to
  change ("starts at 3.8 s and what it does takes 0.5 s, but it has 0.2 s: start it 0.3 s earlier"). Change exactly
  that and build again.
- `SHORT {"name":"mix.m4a","have":8.852,"asked":12}`: a sound or a video shorter than the time it was laid for.
  It plays to its end and stops: give it a shorter box or a longer file.
- A `layout` warning names a text too small, past the clear area or out of its card.

`review` prints `issues`: a text gone before it can be read, two texts on each other, a flash. An empty list is
the goal.

## The loop

1. Write the whole `film.js` at once, from [docs/KIT.md](docs/KIT.md). Start from the example there or from
   `bench/project/film.js`; compose from the kit's pieces and write a raw node only for what the kit has no piece for.
2. Build with `--frames` at the opening, each main moment and the end. Mend every refusal and warning.
3. Look at the frames once. Mend what is broken (missing, cut by the frame, on top of each other, unreadable), in
   one edit, then look again only at what changed.
4. Render, then `review`. Mend its issues, render again.

## Render options

| Option | What it does |
| --- | --- |
| `--range a:b` | only those seconds, for a quick look at one moment |
| `--quality draft` | faster and rougher, for a check |
| `--scale 2` | a 1920x1080 film drawn at 3840x2160, every length scaled, nothing stretched |
| `--depth 10` | HEVC (or `--codec av1`) at 10 bits |
| `--hdr hlg` | real HDR (HLG, BT.2020) |
| `--accel gpu` | the machine's own encoder (VideoToolbox, NVENC) |
| `--workers N` | how many processes draw frames; fewer on a busy machine |

## Know before you start

- A film is a whole scene with its own timing, not a page. Every `at` is seconds from the start of the box the
  node is in, and a node lives until its box ends. The runner refuses anything that does not fit its life.
- Text is in any language and script through the kit. The fonts in `assets/fonts/` are measured, so the kit
  knows how wide a line is (`k.width`, `k.fit`): use them.
- Every file the film uses is in its folder: `p.add("assets/...")`. A logo is its own file, never redrawn.
- No DOM, no CSS, no npm library that draws in a browser: if the film needs a web page's own content, a browser
  engine (HyperFrames, Remotion) is the tool. See [the comparison](README.md#compared-with-remotion-and-hyperframes).
- `examples/` holds whole films with their scripts (`launch`, `wrapped`, `co2`); the showreel's script
  (`examples/reel/film.js`) is there to read, its media is not in the repository.
