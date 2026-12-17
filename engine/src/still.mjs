// One frame of a film as a PNG: the render list of the moment, its pictures and video frames read, its effects
// made ready, its texts shaped, and all of it painted on a canvas of the scene's size.
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";

import { stat, readFile } from "node:fs/promises";

import { paint, rasterizeShaderItems, resolveEffects, setDensity } from "./draw.mjs";
import { fontIds, hasAutoLayout, loadYoga, solveGroup } from "./layout.mjs";
import { buildRenderList } from "./renderlist.mjs";
import { createShaders, textureSource } from "./shader.mjs";
import { textGeometry, textItems } from "./shapedtext.mjs";

const run = promisify(execFile);
const KEPT_TEXTS = 512;

let skia = null;
/** Skia for Node (@napi-rs/canvas, MIT), loaded when the first frame is drawn. */
let measuring = null;
/** A canvas context to measure text with, once the library is loaded (`await canvasLibrary()` first). */
export function measuringContext() {
  if (!skia) throw new Error("layout: the canvas a text with no font file is measured with is not loaded");
  return (measuring ??= skia.createCanvas(1, 1).getContext("2d"));
}
export async function canvasLibrary() {
  try {
    if (!skia) {
      const module = await import("@napi-rs/canvas");
      skia = module.default ?? module;
    }
    return skia;
  } catch (error) {
    throw new Error(`frame(): the engine's libraries are not installed (npm ci in the engine's folder): ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

/** The frame of a video that is on the screen at `t`: frames change at whole intervals of the video's own rate. */
async function videoFrame(file, t, { createCanvas, ImageData }) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,avg_frame_rate,r_frame_rate", "-of", "json", file]);
  const stream = JSON.parse(stdout).streams?.[0];
  if (!stream) throw new Error(`${file}: ffprobe found no video stream`);
  const rate = String(stream.avg_frame_rate ?? "").match(/^(\d+)\/(\d+)$/) ?? String(stream.r_frame_rate ?? "").match(/^(\d+)\/(\d+)$/);
  const fps = rate && Number(rate[2]) > 0 ? Number(rate[1]) / Number(rate[2]) : 30, width = Number(stream.width), height = Number(stream.height);
  const start = Math.floor(Math.max(0, t) * fps + 1e-7) / fps;
  const args = ["-nostdin", "-v", "error", "-xerror", ...(start > 0 ? ["-ss", Math.max(0, start - 1e-6).toFixed(6)] : []), ...(file.endsWith(".webm") ? ["-c:v", "libvpx-vp9"] : []),
    "-i", file, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1"];
  let raw;
  try {
    raw = (await run("ffmpeg", args, { encoding: "buffer", maxBuffer: width * height * 4 + 1024 })).stdout;
  } catch (cause) {
    throw new Error(`${file}: decoder at ${t.toFixed(3)}s: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
  }
  if (raw.length < width * height * 4) throw new Error(`${file}: decoder at ${t.toFixed(3)}s: decoded no frame`);
  const native = createCanvas(width, height);
  native.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(raw.buffer, raw.byteOffset, width * height * 4), width, height), 0, 0);
  return { native, width, height };
}

/** One frame as a PNG. */
export async function drawStill(dir, doc, time, stage) {
  const { canvas, problems } = await drawFrame(dir, doc, time, stage);
  return { png: canvas.toBuffer("image/png"), problems };
}

/** `doc`: the document in its normal form. `stage`: what lasts from frame to frame: the project's `fonts` and
 *  `env` (measure.mjs), its `stills` read once, its shaders' context (`gpu`), and for a render `videos`, the
 *  readers that go through the video files in order. Gives `{ canvas, problems }`: `problems` names what of the
 *  frame was not drawn. */
export async function drawFrame(dir, doc, time, stage) {
  const frame = await openFrame(dir, doc, time, stage);
  return { canvas: await frame.compose(frame.list), problems: [...frame.problems] };
}

/** A frame opened and not yet painted: its `list` and `slots`, and `compose(list)`, which paints that list or a
 *  part of it (a 10-bit render paints what lies under the videos, what lies over them and their stencils apart).
 *  `withVideo: false` leaves the videos' places empty: they are not painted by the canvas then. */
export async function openFrame(dir, doc, time, stage, { withVideo = true } = {}) {
  const { fonts, env, stills, gpu, videos } = stage, kept = (stage.shaped ??= new Map());
  const library = await canvasLibrary(), { createCanvas, loadImage } = library;
  const scene = doc.scenes.find((each) => each.id === doc.activeSceneId) ?? doc.scenes[0];
  let solve = null;
  if (hasAutoLayout(doc)) {      // a frame whose layout moves in time is laid out for the moment it is drawn at
    const yoga = await loadYoga();
    await fonts.preload([...new Set(doc.assets.filter((asset) => asset.kind === "font").map((asset) => asset.id))].slice(0, 8));
    solve = (group) => solveGroup(group, yoga, env);
  }
  // `stage.scale`: the film drawn that many times its size, every length of it with it (a render's `--scale`)
  const scale = stage.scale ?? 1;
  setDensity(scale);
  const built = buildRenderList(doc, time, { solve, scale });
  if (!built) throw new Error(`no render list at ${time.toFixed(3)}s`);
  const read = new Map(), taken = new Set();
  for (const slot of built.slots) {
    const asset = doc.assets.find((a) => a.id === slot.assetId), key = `${slot.assetId}@${slot.time.toFixed(6)}`;
    if (!asset) throw new Error(`native frame: missing asset "${slot.assetId}"`);
    if (!read.has(key)) {
      const file = join(dir, asset.uri.replace(/^fs:/, ""));
      if (asset.kind === "image") {
        if (!stills.has(asset.id)) {
          const image = await loadImage(file), native = createCanvas(image.width, image.height);
          native.getContext("2d").drawImage(image, 0, 0);
          stills.set(asset.id, native);
        }
        read.set(key, { native: stills.get(asset.id), width: asset.width ?? scene.width, height: asset.height ?? scene.height });
      } else if (asset.kind === "video" && !withVideo) continue;
      else if (asset.kind === "video") read.set(key, videos ? await videos.frame(asset.id, file, slot.time, taken) : await videoFrame(file, slot.time, library));
      else throw new Error(`native frame: unsupported visual asset "${asset.name}" (${asset.kind})`);
    }
    slot.target.frame = read.get(key);
  }
  // A text is shaped when it is first painted: an item painted alone for a shader is a copy of the list's.
  await fonts.preload(fontIds(textItems(built.list.items)));
  // Its geometry depends on what is written and how, not on where it stands, so a text that does not change
  // from frame to frame is shaped once for a whole render (`kept`: the last few hundred).
  const shaped = new WeakMap();
  const texts = { has: (item) => item.kind === "text" && Boolean(item.typography), set: (item, geometry) => shaped.set(item, geometry),
    get(item) {
      if (shaped.has(item)) return shaped.get(item);
      const key = JSON.stringify([item.text, item.fontSize, item.letterSpacing, item.lineHeight, item.align, item.width, item.typography, item.textProgress, item.textMode, item.motion, item.stroke?.width ?? 0]);
      let geometry = kept.get(key);
      if (geometry) kept.delete(key);
      else geometry = fonts.prepared(item.typography, (face, layoutParagraph) => textGeometry(face, item, layoutParagraph));
      kept.set(key, geometry);
      if (kept.size > KEPT_TEXTS) kept.delete(kept.keys().next().value);
      shaped.set(item, geometry);
      return geometry;
    } };
  const draw = (list) => {
    const target = createCanvas(list.width, list.height);
    paint(list, target, createCanvas, texts, lookNow);
    return target;
  };
  /** The project's one WebGL context, made when the first shader is met. */
  const shaders = () => (gpu.shaders ??= createShaders(library, async (assetId, limit) => {
    const asset = doc.assets.find((entry) => entry.id === assetId);
    if (!asset) throw new Error(`native shader: unknown texture asset "${assetId}"`);
    return textureSource(asset, join(dir, asset.uri.replace(/^fs:/, "")), limit, library, { stat, readFile });
  }));
  const shader = (kind, frame, params) => shaders().apply(kind, frame, params, time);
  const lookNow = (kind, frame, params) => shaders().applyNow(kind, frame, params, time);
  const problems = new Set(), resolve = (items) => resolveEffects(items, createCanvas, problems, shader);
  return { list: built.list, slots: built.slots, problems,
    async compose(list) {
      const rasterized = await rasterizeShaderItems(list, draw, resolve, (item) => texts.get(item)?.bounds);
      return draw({ ...rasterized, items: await resolve(rasterized.items), width: list.width, height: list.height });
    } };
}
