---
name: ketara
description: "Make a motion-graphics video (a promo, a launch film, a title, kinetic type, an animated chart or interface) as one JavaScript script rendered by Ketara, with no browser. Use when asked to make or render a video from code with Ketara."
---
# Ketara

1. If there is no clone yet: `git clone https://github.com/breslavsky/ketara && cd ketara && (cd engine && npm ci)`.
   Node 24, `ffmpeg` and `ffprobe` must be on the path.
2. Read `AGENTS.md` in the clone (install, the commands, what the build prints, the loop), then `docs/KIT.md` (the
   script's contract and the whole kit) before writing a line of the film.
3. `cp -RL bench/project <film>`, write `<film>/film.js`, then build, look, render and review as `AGENTS.md` says.

Install this skill by copying this folder into `~/.claude/skills/ketara/`.
