// Builds a film's folder as Motion Fab does: the film script (film.js) through the runner (film.mjs) into a project
// the engine renders.
//
//   node runner/build.mjs <film folder> --project <dir> [--frames 0.5,1.2]
//
// The folder holds film.js, the kit as lib/ and its assets. `--frames` also draws those seconds of the film as
// <project>/renders/frame-000.png, frame-001.png... What the runner says of the film (its facts, what it mended,
// what it refuses) is printed as it is.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), [folder, ...rest] = process.argv.slice(2);
const named = {};
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith("--")) named[rest[i].slice(2)] = rest[++i];
if (!folder || !named.project) {
  console.error("usage: node runner/build.mjs <film folder> --project <dir> [--frames 0.5,1.2]");
  process.exit(2);
}
const source = path.resolve(folder), engine = path.join(here, "..", "engine");
if (!fs.existsSync(path.join(source, "film.js"))) {
  console.error(`${source} has no film.js`);
  process.exit(2);
}
// the runner imports the film beside itself, so both stand in the film's folder while it is built
const copies = [[path.join(source, "film.js"), path.join(source, "__film__.js")], [path.join(here, "film.mjs"), path.join(source, "__runner__.mjs")]];
let code = 1;
try {
  for (const [from, to] of copies) fs.copyFileSync(from, to);
  fs.rmSync(path.resolve(named.project), { recursive: true, force: true });
  const frames = JSON.stringify((named.frames ?? "").split(",").filter(Boolean).map(Number));
  code = spawnSync(process.execPath, [path.join(engine, "engine.mjs"), "build", "__runner__.mjs"], { cwd: source, stdio: "inherit",
    env: { ...process.env, PURE_MOTION_PROJECT: path.resolve(named.project), PURE_MOTION_ENGINE: engine, PURE_MOTION_FRAMES: frames } }).status ?? 1;
} finally {
  for (const [, to] of copies) fs.rmSync(to, { force: true });
}
process.exit(code);
