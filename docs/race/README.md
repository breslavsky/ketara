# The race: one film, rendered by HyperFrames and by Ketara

The same ten-second film at 1920x1080 and 30 fps (two lines of a title that rise, a grid of 48 tiles that pop in,
a count up to a million, twelve bars), written twice from the same numbers (`scene.json`): as an HTML page with
GSAP for HyperFrames 0.9.19 (`hyperframes/`) and as a film script for Ketara (`ketara/`).

Each render was timed by `measure.py`: its wall seconds and the peak memory of its whole process tree (every Chrome,
ffmpeg and worker it starts), at `nice -n 10`. Three rounds on an Apple M4 Pro (14 cores, 24 GB) that was doing other
work meanwhile (its load is in every line of `runs.jsonl`). The medians:

| | Seconds | Peak memory |
| --- | --- | --- |
| HyperFrames, its own number of workers | 10.92 | 4.0 GB |
| Ketara, its own number of workers | 0.32 to build + 3.46 to render | 1.6 GB |
| HyperFrames, 2 workers | 11.24 | 1.6 GB |
| Ketara, 2 workers | 0.32 to build + 3.74 to render | 1.5 GB |

Ketara was 2.9 times faster at each one's own settings and 2.8 times faster with two workers each. With two workers
the two take the same memory; at their own settings HyperFrames takes 2.5 times more. The film is light: a heavy
one (video, shaders, many texts) was not raced. Remotion was not raced.

```bash
# HyperFrames' side, in hyperframes/: npm i hyperframes@0.9.19, then
python3 ../measure.py hf-auto . ./node_modules/.bin/hyperframes render . -o out/hf.mp4 --quiet
# Ketara's side, from the repository's root
node runner/build.mjs docs/race/ketara --project /tmp/race-ketara
python3 docs/race/measure.py ketara-auto . node engine/engine.mjs render /tmp/race-ketara --out /tmp/race-ketara/ketara.mp4
```
