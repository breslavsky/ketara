// A project as a film script holds it: `add` brings a file in, `cut` puts a file on the timeline, `compose` puts a
// tree of nodes there, `read` hands the document back. Cuts and compose calls are kept as they are made and put
// into the document together, the cuts first, when the film is read, drawn or rendered.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { basename, extname, isAbsolute, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";

import { placedClip, place } from "./clips.mjs";
import { compose } from "./compose.mjs";
import { emptyDocument, normalized } from "./document.mjs";
import { fontIds, hasAutoLayout, loadYoga, lowerLayout, needsLayout, reflow, reflowNodes } from "./layout.mjs";
import { createFonts, layoutEnv } from "./measure.mjs";
import { renderProject } from "./render.mjs";
import { canvasLibrary, drawStill, measuringContext } from "./still.mjs";
import { index as indexOf, oneOf, optionalPositiveSeconds, requireString, seconds } from "./params.mjs";

const run = promisify(execFile);
const MIME = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mkv": "video/x-matroska", ".m4a": "audio/mp4", ".mp3": "audio/mpeg",
  ".wav": "audio/wav", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
const FONT_MIME = { ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf" };
const KEYS = ["dir", "size", "fps", "background"];

/** What a file is: a font by its extension, anything else by what ffprobe finds in it. */
async function probe(file) {
  const ext = extname(file).toLowerCase();
  if (ext === ".html" || ext === ".htm") throw new Error(`${file}: HTML scenes are not supported; use native compose nodes or import rendered video`);
  if (FONT_MIME[ext]) return { kind: "font", mimeType: FONT_MIME[ext], duration: null, width: null, height: null };
  const mimeType = MIME[ext] ?? "application/octet-stream";
  const still = mimeType.startsWith("image/");
  try {
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", file]);
    const probed = JSON.parse(stdout), streams = probed.streams ?? [], video = streams.find((s) => s.codec_type === "video");
    if (!video && !streams.some((s) => s.codec_type === "audio")) throw new Error("no video, image or audio stream");
    const duration = probed.format?.duration ? Number(probed.format.duration) : null, kind = still ? "image" : video ? "video" : "audio";
    return { kind, mimeType, duration: kind === "image" || !Number.isFinite(duration) ? null : duration, width: video?.width ?? null, height: video?.height ?? null };
  } catch (error) {
    throw new Error(`ffprobe failed for ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
async function sha256(file) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
}
/** A file's id is its content's: the same file added twice is one asset. */
const assetId = (hash) => [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join("-");
const KIND_EXT = { image: ".png", video: ".mp4", audio: ".m4a", font: ".ttf" };

export function checkOptions(options) {
  const right = "project({ size: \"1920x1080\", fps: 30, background: \"#000\" })";
  if (typeof options === "string") throw new Error(`project() takes one options object, not a directory string. Use ${right}, and put the directory in \`dir\` if it is not the script's own folder.`);
  if (typeof options !== "object" || options === null || Array.isArray(options)) throw new Error(`project() takes one options object. Use ${right}.`);
  const unknown = Object.keys(options).filter((key) => !KEYS.includes(key));
  if (unknown.length > 0) throw new Error(`project() does not understand ${unknown.map((k) => `\`${k}\``).join(", ")}. Known options: ${KEYS.join(", ")}.`);
  const { size, fps, dir, background } = options;
  if (size !== undefined) {
    if (typeof size !== "string") throw new Error(`project() size must be a string like "1920x1080", got ${typeof size}.${typeof size === "object" && size !== null && "width" in size && "height" in size ? ` Write "${String(size.width)}x${String(size.height)}".` : ""}`);
    if (!/^\d+x\d+$/.test(size)) throw new Error(`project() size must look like "1920x1080", got "${size}".`);
  }
  if (fps !== undefined && (typeof fps !== "number" || !Number.isFinite(fps) || fps <= 0)) throw new Error(`project() fps must be a positive number, got ${JSON.stringify(fps)}.`);
  if (dir !== undefined && typeof dir !== "string") throw new Error(`project() dir must be a string, got ${typeof dir}.`);
  if (background !== undefined && typeof background !== "string") throw new Error(`project() background must be a CSS colour string, got ${typeof background}.`);
}

/** A media node names its file by the handle `p.add()` gave: the handle becomes the asset's id. */
function withAssets(nodes, where = "nodes") {
  return nodes.map((raw, i) => {
    if (raw === null || typeof raw !== "object") return raw;
    const node = { ...raw }, at = `${where}[${i}]`;
    if (node.kind === "media") {
      const file = node.file;
      if (file === undefined || file === null) throw new Error(`${at}: <media> needs file={handle} — the value p.add() returned`);
      if (typeof file.id !== "string") throw new Error(`${at}: <media> file must be the handle p.add() returned, not ${typeof file === "string" ? `the path "${file}"` : typeof file}`);
      node.assetId = file.id;
      delete node.file;
    }
    if (Array.isArray(node.children)) node.children = withAssets(node.children, `${at}.children`);
    return node;
  });
}

export async function createProject(dir, options, log = () => {}) {
  dir = resolve(dir);
  const [width = 1920, height = 1080] = (options.size ?? "1920x1080").split("x").map(Number);
  for (const sub of ["media", "renders"]) await mkdir(join(dir, sub), { recursive: true });
  // A film built again into its folder is the same project with an empty timeline: its files stay, its size cannot change.
  const before = await readFile(join(dir, "project.json"), "utf8").then(JSON.parse, () => null);
  const doc = before ? normalized(before) : emptyDocument(basename(dir), { width, height, fps: options.fps ?? 30 }), scene = doc.scenes[0];
  if (before) {
    const differs = [];
    if (options.size !== undefined && (scene.width !== width || scene.height !== height)) differs.push(`size is ${scene.width}x${scene.height}, asked for ${width}x${height}`);
    if (options.fps !== undefined && scene.fps !== options.fps) differs.push(`fps is ${scene.fps}, asked for ${options.fps}`);
    if (differs.length) throw new Error(`project ${dir} already exists and ${differs.join("; ")}. A project's size and fps are set once at creation — build into a fresh dir or match the existing project.`);
    for (const each of doc.scenes) each.tracks = [];
  }
  if (options.background !== undefined) scene.background = { type: "solid", color: options.background };
  const cuts = [], overlays = [], laneTrack = new Map(), laneEnds = [0];
  let done = 0, doneOverlays = 0, spineEnd = 0, lastCutAt = 0, disk = Promise.resolve();
  const oneAtATime = (work) => { const result = disk.then(work); disk = result.catch(() => undefined); return result; };
  const save = async () => {
    const path = join(dir, "project.json"), temp = `${path}.tmp-${process.pid}`;
    doc.modifiedAt = Date.now();
    await writeFile(temp, JSON.stringify(normalized(doc), null, 2) + "\n");
    await rename(temp, path);
  };

  const fonts = createFonts(async (id) => {
    const asset = doc.assets.find((entry) => entry.id === id && entry.kind === "font");
    if (!asset) throw new Error(`native layout: unknown font asset "${id}"`);
    return readFile(join(dir, asset.uri.replace(/^fs:/, "")));
  });
  const env = layoutEnv(doc, fonts, measuringContext);
  /** A text with no font file is measured by a canvas: the library is loaded before a layout that has one. */
  const plainTexts = async (nodes) => {
    const plain = (node) => (node.kind === "text" && node.typography == null) || (Array.isArray(node.children) && node.children.some(plain));
    if (nodes.some(plain)) await canvasLibrary();
  };
  /** Rows and columns of a compose call replaced by placed nodes. */
  const lowered = async (nodes) => {
    if (!needsLayout(nodes)) return nodes;
    const yoga = await loadYoga();
    await fonts.preload(fontIds(nodes));
    await plainTexts(nodes);
    return lowerLayout(nodes, yoga, env);
  };
  /** Frames that lay their children out, on the top clips a call added, given their sizes and places. */
  const laidOut = async (before) => {
    if (!hasAutoLayout(doc)) return;
    const fresh = new Set(doc.scenes.flatMap((each) => each.tracks.flatMap((track) => track.clips)).filter((clip) => !before.has(clip)));
    const nodes = reflowNodes(doc, fresh);
    if (nodes.length === 0) return;
    const yoga = await loadYoga();
    await fonts.preload(fontIds(nodes));
    await plainTexts(nodes);
    reflow(doc, fresh, yoga, env);
  };
  const stills = new Map(), gpu = { shaders: null };      // pictures read once and drawn in every frame; the WebGL context of the shaders
  const topClips = () => new Set(doc.scenes.flatMap((each) => each.tracks.flatMap((track) => track.clips)));

  await save();     // a project is on disk from the start: a film built again finds its files there

  /** A compose call takes the first lane free at its time; lane 0 is the spine the cuts stand on. */
  const laneFor = (at, end) => {
    for (let lane = 1; lane < laneEnds.length; lane++) if ((laneEnds[lane] ?? 0) <= at + 1e-9) { laneEnds[lane] = end; return lane; }
    laneEnds.push(end);
    return laneEnds.length - 1;
  };
  /** Everything said since the last time goes into the document: a lane keeps the track its first clip landed on. */
  const settle = async () => {
    await disk;
    if (done === cuts.length && doneOverlays === overlays.length) return;
    for (const item of cuts.slice(done).sort((a, b) => a.lane - b.lane || a.at - b.at)) {
      const verb = "place", raw = { assetId: item.assetId, at: item.at, duration: item.duration, trimStart: item.trimStart, fit: item.fit };
      const known = laneTrack.get(item.lane), wanted = requireString(verb, raw, "assetId"), asset = doc.assets.find((a) => a.id === wanted);
      if (!asset) throw new Error(`${verb}: "assetId" "${wanted}" is not in this document's asset list (import it first; known: ${doc.assets.length === 0 ? "none" : doc.assets.map((a) => a.id).join(", ")})`);
      const clip = placedClip(verb, { asset, scene, at: seconds(verb, raw, "at"), duration: optionalPositiveSeconds(verb, raw, "duration"), trimStart: seconds(verb, raw, "trimStart", 0),
        fit: oneOf(verb, raw, "fit", ["cover", "contain", "fill"], "cover") });
      const landed = place(verb, scene, known === undefined ? null : indexOf(verb, { trackIndex: known }, "trackIndex"), clip);
      if (known === undefined) laneTrack.set(item.lane, landed);
    }
    for (const item of overlays.slice(doneOverlays)) {
      const known = laneTrack.get(item.lane), nodes = await lowered(item.nodes), before = topClips();
      const landed = compose(doc, { at: item.at, duration: item.duration, name: item.name, nodes, ...(item.camera ? { camera: item.camera } : {}), ...(known !== undefined ? { trackIndex: known } : {}) });
      await laidOut(before);
      if (known === undefined) laneTrack.set(item.lane, landed);
    }
    done = cuts.length;
    doneOverlays = overlays.length;
    await save();
  };

  return {
    async add(file) {
      return oneAtATime(async () => {
        const source = resolve(isAbsolute(file) ? file : join(dir, file)), info = await stat(source).catch(() => null);
        if (!info?.isFile()) throw new Error(`not a file: ${source}`);
        const [hash, probed] = await Promise.all([sha256(source), probe(source)]);
        const name = basename(source), path = `media/${hash}${extname(name).toLowerCase() || KIND_EXT[probed.kind]}`;
        if (!(await stat(join(dir, path)).catch(() => null))) await copyFile(source, join(dir, path));
        let ref = doc.assets.find((a) => a.hash === hash);
        if (!ref) {
          ref = { id: assetId(hash), name, kind: probed.kind, mimeType: probed.mimeType, byteSize: info.size, duration: probed.duration, width: probed.width, height: probed.height, uri: `fs:${path}`, hash };
          doc.assets.push(ref);
          await save();
        }
        return { id: ref.id, name: ref.name, uri: ref.uri.replace(/^fs:/, ""), duration: ref.duration, width: ref.width, height: ref.height };
      });
    },
    cut(file, cut = {}) {
      const from = cut.from ?? 0, available = file.duration === null ? null : file.duration - from, dur = cut.dur ?? available;
      if (dur === null || !(dur > 0)) throw new Error(`cut(${file.name}): need a positive dur — the source is ${file.duration ?? "unknown"}s long and from=${from}`);
      if (available !== null && dur > available + 1e-6) throw new Error(`cut(${file.name}): from=${from} + dur=${dur} exceeds the source (${file.duration}s)`);
      const at = cut.at ?? spineEnd;
      cuts.push({ assetId: file.id, at, duration: dur, trimStart: from, fit: cut.fit ?? "cover", lane: 0 });
      lastCutAt = at;
      spineEnd = Math.max(spineEnd, at + dur);
      laneEnds[0] = spineEnd;
    },
    compose(nodes, call) {
      const tree = Array.isArray(nodes) ? nodes : [nodes];
      if (!tree.length) throw new Error("compose(): needs at least one node — an empty tree renders nothing");
      if (!(call?.dur > 0)) throw new Error("compose(): dur must be a positive number of seconds");
      const at = call.at ?? lastCutAt, lane = laneFor(at, at + call.dur), only = tree.length === 1 ? tree[0] : null;
      const authored = typeof only?.name === "string" && only.name !== "" ? only.name : null;
      overlays.push({ nodes: withAssets(tree), at, duration: call.dur, lane, camera: call.camera, name: call.name ?? authored ?? `overlay-${String(overlays.length + 1).padStart(2, "0")}` });
    },
    duration: () => Math.max(spineEnd, ...laneEnds),
    async frame(time, out) {
      await settle();
      const path = join(dir, out);
      await mkdir(resolve(path, ".."), { recursive: true });
      if (!Number.isFinite(time) || time < 0) throw new Error("frame time must be non-negative and finite");
      if (!/\.png$/i.test(out)) throw new Error("frame output must be a .png file");
      const started = performance.now(), { png, problems } = await drawStill(dir, normalized(doc), time, { fonts, env, stills, gpu, videos: null });
      await writeFile(path, png);
      log(`frame ${time}s -> ${out}`);
      return { time, out, byteSize: png.length, width: scene.width, height: scene.height, renderMs: performance.now() - started, diagnostics: problems };
    },
    async render(out, options = {}) {
      if (options.depth !== undefined && options.depth !== 8 && options.depth !== 10) throw new Error(`render(): depth must be 8 or 10, got ${JSON.stringify(options.depth)}`);
      if (options.shards !== undefined && (!Number.isInteger(options.shards) || options.shards < 1)) throw new Error(`render(): shards must be a positive integer, got ${JSON.stringify(options.shards)}`);
      if (options.concurrency !== undefined && (!Number.isInteger(options.concurrency) || options.concurrency < 1)) throw new Error(`render(): concurrency must be a positive integer, got ${JSON.stringify(options.concurrency)}`);
      await settle();
      log(`render ${Math.max(spineEnd, ...laneEnds).toFixed(2)}s -> ${out}`);
      return renderProject(dir, { out, quality: options.draft ? "draft" : "final", workers: options.concurrency, shards: options.shards, depth: options.depth, lossless: options.lossless,
        bitrate: options.bitrate, accel: options.accel, codec: options.codec, onProgress: (line) => console.error(line) });
    },
    async read() {
      await settle();
      return normalized(JSON.parse(await readFile(join(dir, "project.json"), "utf8").catch(() => JSON.stringify(doc))));
    },
  };
}
