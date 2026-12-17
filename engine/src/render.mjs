// A film rendered to a file. The film is cut into windows of frames; every window is drawn by a process of its
// own and piped as raw pixels into ffmpeg (x264, BT.709, tagged so), a few at a time; the film's sound is mixed
// once, beside them, into AAC; then the windows are joined without encoding again and the sound laid under.
// A draft is the film at half its size and a low bitrate: cheap to look at.
import { spawn } from "node:child_process";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { availableParallelism, totalmem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { CHANNELS, SAMPLE_RATE, createMixer } from "./audio.mjs";
import { normalized } from "./document.mjs";
import { inputQueue } from "./ffmpeg.mjs";
import { createFonts, layoutEnv } from "./measure.mjs";
import { HLG_PARAMS, HLG_TAGS, hlgCube, paintedToHlg } from "./colour.mjs";
import { judged, measureFrames } from "./review.mjs";
import { canvasLibrary, drawFrame, measuringContext, openFrame } from "./still.mjs";
import { TenBitRefusal, renderTenBitWindow } from "./tenbit.mjs";
import { createVideos } from "./video.mjs";

const FRAMES_PER_WINDOW = 1200, RESERVED_MEMORY_MB = 1536, STALL_MS = 20000;
const BT709 = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"];

/** Half a side, even: what an encoder takes. */
const halfEven = (n) => Math.max(2, Math.round(n / 4) * 2);
/** A bitrate that follows how many pixels a picture has and how often they change: a tenth of a bit a pixel a
 *  frame for a film (1080p30 near 6 Mbit/s), a third of that for a draft, never under 2 nor over 120 Mbit/s. */
function videoBitrate(width, height, fps, draft) {
  if (!(width > 0) || !(height > 0) || !(fps > 0)) throw new Error(`videoBitrate: needs a real size and frame rate, got ${width}x${height} @ ${fps}`);
  return Math.round(Math.min(12e7, Math.max(2e6, width * height * fps * (draft ? 0.03 : 0.1))));
}
function checkBitrate(bitrate, label = "bitrate") {
  if (bitrate === undefined) return;
  if (!Number.isSafeInteger(bitrate) || bitrate <= 0) throw new Error(`${label} must be a positive safe integer in bits per second, got ${String(bitrate)}`);
}
/** The machine's hardware encoder, by the family ffmpeg names it with: Apple's VideoToolbox on a Mac, NVENC on Linux. */
export const hardwareFamily = () => (process.platform === "darwin" ? "videotoolbox" : process.platform === "linux" ? "nvenc" : null);
/** H.264 or HEVC written by the machine's own encoder (`hw`: "videotoolbox" or "nvenc"): constant quality where no
 *  bitrate is asked, under the same ceiling as the software encoders. */
function hardwareArgs(hw, hevc, ten, draft, bitrate, maxrate) {
  const name = `${hevc ? "hevc" : "h264"}_${hw}`, profile = ["-profile:v", ten ? "main10" : hevc ? "main" : "high"], format = ["-pix_fmt", ten ? "p010le" : "yuv420p", ...(hevc ? ["-tag:v", "hvc1"] : [])];
  const fixed = bitrate === undefined ? null : ["-b:v", String(bitrate), "-maxrate", String(bitrate), "-bufsize", String(bitrate * 2)];
  if (hw === "nvenc") return ["-c:v", name, ...profile, "-preset", draft ? "p3" : "p5", ...(fixed ?? ["-rc", "vbr", "-cq", draft ? "28" : "18", "-b:v", "0", "-maxrate", String(maxrate), "-bufsize", String(maxrate * 2)]), ...format];
  return ["-c:v", name, ...profile, "-allow_sw", "1", ...(fixed ?? ["-q:v", draft ? "50" : "72"]), ...format];
}
/** The codec's arguments. At 8 bits x264; at 10 bits x265 Main10 (`hevc`) or SVT-AV1 (`av1`), and without loss
 *  x265's own lossless or, for AV1, FFV1, which an MP4 cannot carry. `hw`: the machine's own encoder for H.264 and
 *  HEVC with loss. `hdr` ("hlg"): the stream says so of itself, not only its file. */
function encoderArgs(outW, outH, fps, draft, threads, bitrate, { depth = 8, codec = "hevc", lossless = false, hw = null, hdr = null } = {}) {
  const maxrate = videoBitrate(outW, outH, fps, false) * 3, preset = ["-preset", draft ? "veryfast" : "fast"], budget = threads ? ["-threads", String(threads)] : [];
  if (hw && !lossless && !(depth === 10 && codec === "av1")) return hardwareArgs(hw, depth === 10, depth === 10, draft, bitrate, maxrate);
  if (depth === 10 && codec === "av1") {
    if (lossless) return ["-c:v", "ffv1", ...budget, "-level", "3", "-slices", "16", "-slicecrc", "1", "-pix_fmt", "yuv420p10le"];
    return ["-c:v", "libsvtav1", ...budget, "-preset", draft ? "10" : "6", ...(bitrate === undefined ? ["-crf", draft ? "30" : "10"] : ["-b:v", String(bitrate)]), "-svtav1-params", "tune=0", "-pix_fmt", "yuv420p10le"];
  }
  if (depth === 10) {
    const x265 = `log-level=error${threads ? `:pools=${threads}` : ""}${hdr === "hlg" ? ":colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc:range=limited" : ""}`;
    if (lossless) return ["-c:v", "libx265", "-preset", "fast", "-x265-params", `lossless=1:${x265}`, "-pix_fmt", "yuv420p10le", "-tag:v", "hvc1"];
    const bits = bitrate === undefined ? ["-crf", draft ? "24" : "12", "-maxrate", String(maxrate), "-bufsize", String(maxrate * 2)] : ["-b:v", String(bitrate), "-maxrate", String(bitrate), "-bufsize", String(bitrate * 2)];
    return ["-c:v", "libx265", ...preset, ...bits, "-x265-params", x265, "-pix_fmt", "yuv420p10le", "-tag:v", "hvc1"];
  }
  const rate = bitrate !== undefined ? ["-b:v", String(bitrate), "-maxrate", String(bitrate), "-bufsize", String(bitrate * 2)]
    : draft ? ["-b:v", String(videoBitrate(outW, outH, fps, true))] : ["-crf", "14", "-maxrate", String(maxrate), "-bufsize", String(maxrate * 2)];
  return ["-c:v", "libx264", ...budget, ...preset, ...rate, "-pix_fmt", "yuv420p"];
}

export async function readProject(dir) {
  const text = await readFile(join(dir, "project.json"), "utf8").catch(() => null);
  if (text === null) throw new Error(`no project.json in ${dir} — build the film first`);
  const doc = normalized(JSON.parse(text)), unsupported = [];
  const walk = (clip) => {
    for (const effect of clip.effects ?? []) if (effect.enabled !== false && effect.kind === "lut") unsupported.push(`  "${clip.name || clip.id}" uses effect "lut"`);
    if (clip.kind === "group") clip.children.forEach(walk);
  };
  for (const scene of doc.scenes) for (const track of scene.tracks) track.clips.forEach(walk);
  if (unsupported.length) throw new Error(`native-only CLI cannot run these pixel effects:\n${unsupported.join("\n")}\nRemove these effects or render this project in the browser editor.`);
  if (!doc.scenes[0]) throw new Error("project has no scene to render");
  return doc;
}
const assetFile = (dir) => (asset) => join(dir, asset.uri.replace(/^fs:/, ""));

/** What is left of a film for whoever draws its frames one after another: its fonts, pictures, video readers and
 *  shaders' context, and `close()` for the end. */
export async function stageOf(dir, doc) {
  const library = await canvasLibrary();
  const fonts = createFonts(async (id) => {
    const asset = doc.assets.find((entry) => entry.id === id && entry.kind === "font");
    if (!asset) throw new Error(`native layout: unknown font asset "${id}"`);
    return readFile(assetFile(dir)(asset));
  });
  const stage = { fonts, env: layoutEnv(doc, fonts, measuringContext), stills: new Map(), gpu: { shaders: null }, videos: createVideos(library) };
  return { stage, close() { stage.videos.dispose(); stage.gpu.shaders?.dispose(); fonts.dispose(); } };
}

/** A built film looked at on its frames (review.mjs): `{ issues, frames, texts, seconds }`. */
/** The frames `first` to `end` of a built film measured for its review (review.mjs): what one of its parts prints. */
export async function reviewWindow(dir, { first, end, step }) {
  const doc = await readProject(dir), scene = doc.scenes[0], { stage, close } = await stageOf(dir, doc);
  try {
    return await measureFrames({ fps: scene.fps, width: scene.width, height: scene.height, step, first, end, open: (time) => openFrame(dir, doc, time, stage) });
  } finally {
    close();
  }
}
/** A built film looked at on its pixels. Its frames are measured in parts, each a process of its own as a render's
 *  windows are, and judged together; `workers` 1 measures here. */
export async function reviewProject(dir, { step, workers } = {}) {
  const doc = await readProject(dir), scene = doc.scenes[0], total = Math.round(scene.duration * scene.fps), started = performance.now();
  const count = Math.max(1, Math.min(workers ?? Math.min(6, Math.max(1, availableParallelism() - 2)), Math.floor(total / 60)));
  let parts;
  if (count === 1) parts = [await reviewWindow(dir, { first: 0, end: total, step })];
  else {
    const launcher = join(dirname(fileURLToPath(import.meta.url)), "..", "engine.mjs"), per = Math.ceil(total / count);
    parts = await Promise.all(Array.from({ length: count }, (_, i) => new Promise((done, fail) => {
      const child = spawn(process.execPath, [launcher, "review-window", dir, "--first", String(i * per), "--end", String(Math.min(total, (i + 1) * per)), ...(step === undefined ? [] : ["--step", String(step)])],
        { stdio: ["ignore", "pipe", "pipe"] });
      const out = [], said = [];
      child.stdout.on("data", (chunk) => out.push(chunk));
      child.stderr.on("data", (chunk) => said.push(chunk));
      child.on("error", fail);
      child.on("close", (code) => {
        try {
          if (code !== 0) throw new Error(`review part ${i + 1} failed: ${Buffer.concat(said).toString().slice(-1200)}`);
          done(JSON.parse(Buffer.concat(out).toString()));
        } catch (error) {
          fail(error);
        }
      });
    })));
  }
  const samples = parts.flatMap((part) => part.samples), lumas = parts.flatMap((part) => part.lumas);
  return { ...judged({ samples, lumas, fps: scene.fps, step, short: Math.min(scene.width, scene.height) }), frames: total, seconds: Math.round((performance.now() - started) / 10) / 100 };
}

/** Bytes into a pipe, waiting while it is full and giving up when whoever reads it has stopped. */
function boundedPipe(stream, label) {
  stream.on("error", () => {});
  const stalled = (ms) => new Error(`${label}: consumer stalled — the pipe stayed full for ${ms} ms with ${Math.round(stream.writableLength / 1048576)} MB queued in Node. Aborting instead of buffering without bound.`);
  return (bytes) => {
    if (stream.destroyed) throw stalled(0);
    if (stream.write(bytes)) return undefined;
    return new Promise((done, fail) => {
      const end = (error) => {
        clearTimeout(timer);
        stream.off("drain", onDrain);
        stream.off("close", onClose);
        stream.off("error", onClose);
        if (error) fail(error);
        else done();
      };
      const onDrain = () => end(), onClose = () => end(stalled(0)), timer = setTimeout(() => end(stalled(STALL_MS)), STALL_MS);
      stream.on("drain", onDrain);
      stream.on("close", onClose);
      stream.on("error", onClose);
    });
  };
}
function encoder(args, label) {
  const ff = spawn("ffmpeg", args, { stdio: ["pipe", "ignore", "pipe"] });
  let said = "";
  ff.stderr.on("data", (chunk) => { said = (said + chunk.toString()).slice(-1200); });
  const closed = new Promise((done, fail) => {
    ff.on("close", (code) => (code === 0 ? done() : fail(new Error(`${label} exited ${code}${said ? `: ${said.trim()}` : ""}`))));
    ff.on("error", fail);
  });
  closed.catch(() => {});
  // When ffmpeg is gone, what it said (or that it could not start) is the error, not that its pipe filled up.
  const pipe = boundedPipe(ff.stdin, label), why = (error) => Promise.race([closed, new Promise((wake) => setTimeout(wake, 2000))]).then(() => { throw error; });
  const write = (bytes) => {
    try {
      const waiting = pipe(bytes);
      return waiting && waiting.catch(why);
    } catch (error) {
      return why(error);
    }
  };
  return { write, async end() { ff.stdin.end(); await closed; }, kill() { ff.stdin.destroy(); if (ff.exitCode === null && ff.signalCode === null) ff.kill("SIGKILL"); } };
}
async function run(command, args) {
  await new Promise((done, fail) => {
    const child = spawn(command, args, { stdio: ["ignore", "ignore", "pipe"] });
    let said = "";
    child.stderr.on("data", (chunk) => { said += chunk.toString(); });
    child.on("close", (code) => (code === 0 ? done() : fail(new Error(`${command} exited ${code}: ${said.slice(-800)}`))));
    child.on("error", fail);
  });
}

/** Frames `first` to `end` of the film (`end` not among them) into one file. What a window's process runs. */
export async function renderWindow({ dir, out, first, end, draft = false, threads, bitrate, depth = 8, codec = "hevc", lossless = false, hw = null, hdr = null, scale = 1, onProgress }) {
  checkBitrate(bitrate);
  checkScale(scale);
  if (scale !== 1 && depth === 10) throw new Error("Node render: --scale draws on the 8-bit canvas; it cannot be used with --depth 10 yet");
  if (lossless && bitrate !== undefined) throw new Error("Node render: lossless and bitrate cannot be used together");
  const doc = await readProject(dir), scene = doc.scenes[0], { fps } = scene, library = await canvasLibrary();
  const width = Math.round(scene.width * scale), height = Math.round(scene.height * scale);
  const outW = draft ? halfEven(width) : width, outH = draft ? halfEven(height) : height;
  const fonts = createFonts(async (id) => {
    const asset = doc.assets.find((entry) => entry.id === id && entry.kind === "font");
    if (!asset) throw new Error(`native layout: unknown font asset "${id}"`);
    return readFile(assetFile(dir)(asset));
  });
  const stage = { fonts, env: layoutEnv(doc, fonts, measuringContext), stills: new Map(), gpu: { shaders: null }, videos: createVideos(library), scale };
  await mkdir(dirname(resolve(dir, out)), { recursive: true });
  // The canvas hands over RGBA with no colour said of it. Left so, ffmpeg would convert it by the BT.601 matrix and
  // write no tags, and every player would read the HD file as BT.709: reds warmer, greens lifted.
  // In an HDR file a window painted whole on the canvas is placed at the reference white (colour.mjs).
  const cube = `${resolve(dir, out)}.hlg.cube`, size = draft ? `scale=${outW}:${outH}:flags=bilinear,` : "";
  const filter = hdr === "hlg" ? `${size}${paintedToHlg(cube)},${HLG_PARAMS}`
    : `scale=${draft ? `${outW}:${outH}:flags=bilinear:` : ""}out_color_matrix=bt709:out_range=tv,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv`;
  const encoderCall = ["-nostdin", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgba", ...inputQueue(4), "-s", `${width}x${height}`, "-r", String(fps), "-i", "pipe:0", "-vf", filter,
    ...encoderArgs(outW, outH, fps, draft, threads, bitrate, { depth, codec, lossless, hw, hdr }), ...(hdr === "hlg" ? HLG_TAGS : BT709), "-movflags", "+faststart", "-y", resolve(dir, out)];
  const started = performance.now(), problems = new Set();
  let ff = null;
  try {
    if (depth === 10) {
      // At 10 bits the videos of the window go round the canvas (tenbit.mjs). A window that cannot be split so
      // is painted whole below, in 8 bits, and written with the same codec, so that the parts still join.
      try {
        return await renderTenBitWindow({ dir, out, first, end, fps, width, height, threads, onProgress, hdr, encoder: encoderArgs(width, height, fps, draft, threads, bitrate, { depth, codec, lossless, hw, hdr }),
          open: (time) => openFrame(dir, doc, time, stage, { withVideo: false }), isVideo: (assetId) => doc.assets.find((a) => a.id === assetId)?.kind === "video",
          sourceOf(assetId) {
            const asset = doc.assets.find((a) => a.id === assetId);
            if (!asset?.width || !asset?.height) throw new TenBitRefusal(`asset ${asset?.name ?? assetId} has no probed pixel size`);
            return { file: assetFile(dir)(asset), width: asset.width, height: asset.height };
          } });
      } catch (error) {
        const refusal = error instanceof TenBitRefusal ? error.message : String(error?.message).startsWith("native shader raster refused:") ? `two-plane export refused: ${error.message}` : null;
        if (refusal === null) throw error;
        onProgress?.(`[two-plane fallback] ${refusal} — window ${first}-${end} renders through the 8-bit compositor`);
      }
    }
    if (hdr === "hlg") await writeFile(cube, hlgCube());
    ff = encoder(encoderCall, "node encoder");
    for (let i = first; i < end; i++) {
      const frame = await drawFrame(dir, doc, i / fps, stage);
      for (const problem of frame.problems) problems.add(problem);
      await ff.write(frame.canvas.data());
      if (i > first && (i - first) % 240 === 0) onProgress?.(`${i - first}/${end - first} frames, ${((performance.now() - started) / (i - first)).toFixed(1)} ms/frame`);
    }
    await ff.end();
    if (problems.size) throw new Error(`node render reported problems:\n  ${[...problems].join("\n  ")}`);
    return { frames: end - first, msPerFrame: (performance.now() - started) / (end - first) };
  } finally {
    ff?.kill();
    await rm(cube, { force: true });
    stage.videos.dispose();
    stage.gpu.shaders?.dispose();
    fonts.dispose();
  }
}

/** The film's sound from `from` to `to` as an AAC file; false when the film is silent there. */
async function mixAudio(dir, doc, outFile, from, to) {
  const mixer = createMixer(doc, assetFile(dir)), CHUNK = SAMPLE_RATE / 10;
  const ff = encoder(["-nostdin", "-v", "error", "-f", "f32le", "-ar", String(SAMPLE_RATE), "-ac", String(CHANNELS), ...inputQueue(64), "-i", "pipe:0", "-c:a", "aac", "-b:a", "192k", "-y", outFile], "audio encoder");
  const firstSample = Math.round(from * SAMPLE_RATE), total = Math.round(to * SAMPLE_RATE) - firstSample;
  let audible = false;
  try {
    for (let at = 0; at < total; at += CHUNK) {
      const n = Math.min(CHUNK, total - at), planes = await mixer.mix((firstSample + at) / SAMPLE_RATE, n), interleaved = new Float32Array(n * CHANNELS);
      if (planes) {
        audible = true;
        for (let i = 0; i < n; i++) {
          interleaved[i * 2] = planes[0][i];
          interleaved[i * 2 + 1] = planes[1][i];
        }
      }
      await ff.write(Buffer.from(interleaved.buffer, 0, n * CHANNELS * 4));
    }
    await ff.end();
    return audible;
  } finally {
    ff.kill();
  }
}

/** The film cut into `count` windows of whole frames, each with the file its part goes to. */
function planWindows({ duration, fps, count, range, out }) {
  if (!(fps > 0)) throw new Error(`fps must be positive, got ${fps}`);
  const from = Math.max(0, range?.start ?? 0), to = Math.min(duration, range?.end ?? duration);
  const firstFrame = Math.round(from * fps), lastFrame = Math.round(to * fps), total = lastFrame - firstFrame;
  if (total <= 0) throw new Error(`nothing to render in range ${from}:${to} of a ${duration}s scene`);
  const n = Math.max(1, Math.min(Math.floor(count), total)), per = Math.floor(total / n);
  const slash = out.lastIndexOf("/"), name = out.slice(slash + 1), dot = name.lastIndexOf("."), folder = `${slash === -1 ? "" : out.slice(0, slash + 1)}parts`;
  return Array.from({ length: n }, (_, index) => {
    const startFrame = firstFrame + index * per, endFrame = index === n - 1 ? lastFrame : startFrame + per;
    return { index, first: startFrame, end: endFrame, start: startFrame / fps, stop: endFrame / fps, frames: endFrame - startFrame,
      part: `${folder}/${dot === -1 ? name : name.slice(0, dot)}.part${String(index).padStart(2, "0")}${dot === -1 ? "" : name.slice(dot)}` };
  });
}

/** A film drawn larger than it is laid out (`--scale 2`: a 1920x1080 film as 3840x2160): 1 to 4 times. */
function checkScale(scale) {
  if (!(typeof scale === "number" && Number.isFinite(scale) && scale >= 1 && scale <= 4)) throw new Error(`scale must be a number from 1 to 4, got ${scale}`);
}

/** `options`: `out`, `quality` ("draft" or "final"), `range`, `workers`, `shards`, `bitrate`, `scale`, `onProgress(line)`. */
export async function renderProject(dir, options) {
  const doc = await readProject(dir), scene = doc.scenes[0], draft = options.quality === "draft", out = options.out;
  if (!/\.(mp4|mov|mkv)$/i.test(out)) throw new Error("a render writes .mp4, .mov or .mkv; a still is p.frame(time, file) in the film script");
  if (options.workers !== undefined && (!Number.isInteger(options.workers) || options.workers < 1)) throw new Error("workers must be a positive integer");
  if (options.shards !== undefined && (!Number.isInteger(options.shards) || options.shards < 1)) throw new Error("Node render: shards must be a positive integer");
  if (options.depth !== undefined && options.depth !== 8 && options.depth !== 10) throw new Error("depth must be 8 or 10");
  if (options.accel !== undefined && !["auto", "cpu", "gpu"].includes(options.accel)) throw new Error("accel must be auto, cpu or gpu");
  if (options.codec !== undefined && !["hevc", "av1"].includes(options.codec)) throw new Error("codec must be hevc or av1");
  checkBitrate(options.bitrate);
  const scale = options.scale ?? 1;
  checkScale(scale);
  if (scale !== 1 && options.depth === 10) throw new Error("Node render: --scale draws on the 8-bit canvas; it cannot be used with --depth 10 yet");
  const depth = options.depth ?? 8, codec = options.codec ?? "hevc", lossless = options.lossless === true;
  if (lossless && options.bitrate !== undefined) throw new Error("Node render: lossless and bitrate cannot be used together");
  if (lossless && depth !== 10) throw new Error("Node render: --lossless needs --depth 10");
  if (lossless && draft) throw new Error("Node render: --lossless and --quality draft contradict");
  if (codec === "av1" && depth !== 10) throw new Error("Node render: --codec av1 needs --depth 10");
  if (lossless && codec === "av1" && !/\.(mkv|mov)$/i.test(out)) throw new Error("Node render: --lossless --codec av1 writes FFV1, which MP4 cannot carry — name the output .mkv or .mov");
  // `--accel gpu`: the machine's own encoder writes the file (VideoToolbox, NVENC); every frame is still painted on the CPU.
  const hw = options.accel === "gpu" ? hardwareFamily() : null, hdr = options.hdr ?? null;
  if (options.accel === "gpu" && hw === null) throw new Error("--accel gpu: this machine has no hardware encoder the engine knows (VideoToolbox on macOS, NVENC on Linux)");
  if (hdr !== null && hdr !== "hlg") throw new Error("hdr must be hlg");
  if (hdr && (depth !== 10 || codec !== "hevc" || lossless)) throw new Error("Node render: --hdr hlg writes 10-bit HEVC: give it --depth 10, and neither --codec av1 nor --lossless");
  const outAbs = resolve(dir, out), from = Math.max(0, options.range?.start ?? 0), to = Math.min(scene.duration, options.range?.end ?? scene.duration);
  const totalFrames = Math.round((to - from) * scene.fps), cores = availableParallelism();
  await mkdir(dirname(outAbs), { recursive: true });
  // A window's process takes about 150 MB and a sixth of a megabyte for every thousand pixels of the frame.
  // At 10 bits x265 alone takes near a gigabyte at 1080p, and under four threads it stops paying for itself.
  const pixels = scene.width * scene.height * scale * scale, byMemory = Math.floor((totalmem() / 1048576 - RESERVED_MEMORY_MB) / (depth === 10 ? 250 + (pixels * 0.7) / 1024 : 150 + (pixels * 0.17) / 1024));
  const workers = Math.max(1, options.workers ?? Math.min(16, cores - 1, depth === 10 ? Math.floor(cores / 4) : Infinity, byMemory));
  const count = options.shards ?? Math.max(1, Math.ceil(totalFrames / FRAMES_PER_WINDOW), Math.min(workers, Math.floor(totalFrames / 120)));
  const windows = planWindows({ duration: scene.duration, fps: scene.fps, count, range: options.range ?? null, out }), inFlight = Math.min(workers, windows.length);
  const threads = Math.max(2, Math.floor(cores / Math.max(1, inFlight))), say = options.onProgress ?? (() => {});
  say(`[node plan] ${windows.length} window(s), ${inFlight} worker(s) x ${threads} threads, ${totalFrames} frames${depth === 10 ? `, 10-bit ${codec}` : ""} -> ${out}`);
  const launcher = join(dirname(fileURLToPath(import.meta.url)), "..", "engine.mjs");
  let next = 0, finished = 0;
  const fallbacks = [];
  const worker = async () => {
    while (next < windows.length) {
      const window = windows[next++], started = performance.now();
      await new Promise((done, fail) => {
        const child = spawn(process.execPath, [launcher, "window", dir, "--first", String(window.first), "--end", String(window.end), "--out", window.part, ...(draft ? ["--quality", "draft"] : []),
          ...(depth === 10 ? ["--depth", "10", "--codec", codec] : []), ...(lossless ? ["--lossless"] : []), ...(hw ? ["--hw", hw] : []), ...(hdr ? ["--hdr", hdr] : []),
          ...(options.bitrate === undefined ? [] : ["--bitrate", String(options.bitrate)]), ...(scale === 1 ? [] : ["--scale", String(scale)]), "--threads", String(threads)], { stdio: ["ignore", "ignore", "pipe"] });
        let said = "";
        child.stderr.on("data", (chunk) => {
          said += chunk.toString();
          for (const line of chunk.toString().split("\n")) {
            if (!line.startsWith("[node] [two-plane")) continue;
            say(line);
            if (line.startsWith("[node] [two-plane fallback] ")) fallbacks.push(line.slice(28));
          }
        });
        child.on("close", (code) => (code === 0 ? done() : fail(new Error(`node window ${window.index + 1} failed: ${said.slice(-1200)}`))));
        child.on("error", fail);
      });
      finished += 1;
      say(`[node shard done] ${window.index + 1}/${windows.length} ${window.start.toFixed(2)}-${window.stop.toFixed(2)}s ${window.frames} frames (${((performance.now() - started) / window.frames).toFixed(1)} ms/frame) — ${finished}/${windows.length} complete`);
    }
  };
  const audioFile = `${outAbs}.audio.m4a`, listFile = `${outAbs}.concat.txt`, joining = join(dirname(outAbs), `.node-joining-${Date.now()}${/\.[a-z0-9]+$/i.exec(out)[0]}`);
  try {
    const [audible] = await Promise.all([mixAudio(dir, doc, audioFile, from, to).then((heard) => (say(heard ? "[node audio] whole timeline mixed" : "[node audio] timeline is silent"), heard)),
      Promise.all(Array.from({ length: inFlight }, worker))]);
    if (windows.length === 1 && !audible) await rename(resolve(dir, windows[0].part), outAbs);
    else {
      await writeFile(listFile, windows.map((w) => `file '${resolve(dir, w.part)}'`).join("\n"));
      const video = audible ? joining : outAbs;
      await run("ffmpeg", ["-nostdin", "-v", "error", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", "-y", video]);
      if (audible) await run("ffmpeg", ["-nostdin", "-v", "error", "-i", video, "-i", audioFile, "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-movflags", "+faststart", "-y", outAbs]);
    }
  } finally {
    for (const file of [audioFile, listFile, joining, ...windows.map((w) => resolve(dir, w.part))]) await rm(file, { force: true });
  }
  return { ok: true, path: out, frames: totalFrames, durationSeconds: to - from, diagnostics: [], fallbacks, backend: "cpu", encoder: hw ?? "software", ...(hdr ? { hdr } : {}) };
}
