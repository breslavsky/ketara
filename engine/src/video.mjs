// The frames of video files read in order: one ffmpeg per place in a file ("a head") that decodes forward as the
// film asks for later frames, started again only when the film goes back or jumps far ahead. A render asks for
// thousands of frames in order, and a decoder started for each would cost more than the drawing.
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";

import { TONE_MAP, transferOf } from "./colour.mjs";

const run = promisify(execFile);
const EPSILON = 1e-7, SEEK_LEAD = 1e-6, REUSE_FRAMES = 90, MAX_HEADS = 3;

/** The index of the frame on the screen at `t`, counted from the frame at `start`: a video's frames change at
 *  whole intervals of its own rate. */
const frameIndex = (t, fps, start) => Math.max(0, Math.floor(t * fps + EPSILON) - Math.floor(start * fps + EPSILON));

export async function videoFacts(file) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,avg_frame_rate,r_frame_rate,nb_frames,duration", "-of", "json", file]);
  const stream = JSON.parse(stdout).streams?.[0];
  if (!stream) throw new Error(`${file}: ffprobe found no video stream`);
  const light = await transferOf(file);
  const rate = String(stream.avg_frame_rate ?? "").match(/^(\d+)\/(\d+)$/) ?? String(stream.r_frame_rate ?? "").match(/^(\d+)\/(\d+)$/);
  const fps = rate && Number(rate[2]) > 0 ? Number(rate[1]) / Number(rate[2]) : 30, declared = Number(stream.nb_frames), duration = Number(stream.duration);
  return { fps, width: Number(stream.width), height: Number(stream.height), light,
    frameCount: Number.isInteger(declared) && declared > 0 ? declared : Number.isFinite(duration) && duration > 0 ? Math.round(duration * fps) : undefined };
}

class Head {
  constructor(file, facts, startTime, library) {
    Object.assign(this, { file, facts, library, frameBytes: facts.width * facts.height * 4 });
    this.canvas = library.createCanvas(facts.width, facts.height);
    this.ctx = this.canvas.getContext("2d");
    this.spawnAt(startTime);
  }
  spawnAt(startTime) {
    this.startTime = frameIndex(startTime, this.facts.fps, 0) / this.facts.fps;
    Object.assign(this, { index: -1, pending: [], pendingBytes: 0, closed: false, failure: null, stderr: "", wake: null });
    const seek = this.startTime > 0 ? ["-ss", Math.max(0, this.startTime - SEEK_LEAD).toFixed(6)] : [];
    const ff = (this.ff = spawn("ffmpeg", ["-nostdin", "-v", "error", "-xerror", ...seek, ...(this.file.endsWith(".webm") ? ["-c:v", "libvpx-vp9"] : []), "-i", this.file,
      // the canvas is SDR: a file in HLG or PQ would stand on it washed out
      ...(this.facts.light === "sdr" ? [] : ["-vf", TONE_MAP]), "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1"], { stdio: ["ignore", "pipe", "pipe"] }));
    const fail = (error) => {
      if (this.ff !== ff) return;
      this.failure ??= error;
      this.wake?.();
    };
    ff.on("error", fail);
    ff.stdout.on("error", fail);
    ff.stderr.on("data", (chunk) => { if (this.ff === ff) this.stderr = (this.stderr + chunk.toString()).slice(-4096); });
    ff.stdout.on("data", (chunk) => {
      if (this.ff !== ff) return;
      this.pending.push(chunk);
      this.pendingBytes += chunk.length;
      if (this.pendingBytes > this.frameBytes * 8) ff.stdout.pause();      // no more than a few frames wait in memory
      this.wake?.();
    });
    ff.on("close", (code, signal) => {
      if (this.ff !== ff) return;
      this.closed = true;
      if (code !== 0 || signal) fail(new Error(`ffmpeg ${signal ? `killed by ${signal}` : `exited ${code}`}`));
      this.wake?.();
    });
  }
  /** The next frame of the file onto the head's canvas; false at the file's end. */
  async pull() {
    while (this.pendingBytes < this.frameBytes) {
      if (this.failure) throw this.failure;
      if (this.closed) {
        if (this.pendingBytes > 0) throw new Error(`incomplete raw video frame (${this.pendingBytes}/${this.frameBytes} bytes)`);
        return false;
      }
      await new Promise((resolve) => {
        this.wake = resolve;
        this.ff.stdout.resume();
      });
      this.wake = null;
    }
    if (this.failure) throw this.failure;
    const buf = Buffer.concat(this.pending), frame = buf.subarray(0, this.frameBytes);
    this.pending = [buf.subarray(this.frameBytes)];
    this.pendingBytes = buf.length - this.frameBytes;
    this.ctx.putImageData(new this.library.ImageData(new Uint8ClampedArray(frame.buffer, frame.byteOffset, frame.byteLength), this.facts.width, this.facts.height), 0, 0);
    this.index += 1;
    return true;
  }
  /** Frames from where the head stands to `t`; negative when `t` is behind it. */
  distanceTo(t) {
    return frameIndex(t, this.facts.fps, this.startTime) - this.index;
  }
  async frameAt(t) {
    let target = frameIndex(t, this.facts.fps, this.startTime);
    if (target < this.index) {
      this.ff.kill("SIGKILL");
      this.spawnAt(Math.max(0, t));
      target = frameIndex(t, this.facts.fps, this.startTime);
    }
    try {
      while (this.index < target) {
        if (await this.pull()) continue;
        const decoded = frameIndex(this.startTime, this.facts.fps, 0) + this.index + 1;
        if (this.facts.frameCount !== undefined && decoded < this.facts.frameCount) throw new Error(`premature EOF after frame ${decoded} of ${this.facts.frameCount}`);
        break;       // past the file's end the last frame stays
      }
      if (this.index < 0) throw new Error("decoded no frame");
      return this.canvas;
    } catch (cause) {
      throw new Error(`${this.file}: decoder at ${t.toFixed(3)}s: ${cause instanceof Error ? cause.message : String(cause)}${this.stderr ? `: ${this.stderr.trim()}` : ""}`, { cause });
    }
  }
}

/** `frame(id, file, t, taken)`: the frame of a file at `t` as `{ native, width, height }`. `taken` holds the heads
 *  whose canvases are already in the frame being drawn: two clips of one file in one frame, at different moments
 *  of the file, never share a head, or the first would show the second's picture. */
export function createVideos(library) {
  const heads = new Map(), facts = new Map();
  return {
    async frame(id, file, t, taken) {
      if (!facts.has(id)) facts.set(id, await videoFacts(file));
      const fact = facts.get(id), own = heads.get(id) ?? [];
      heads.set(id, own);
      const free = own.filter((head) => !taken.has(head));
      let best = null, distance = Infinity;
      for (const head of free) {
        const d = head.distanceTo(t);
        if (d >= 0 && d < distance) [best, distance] = [head, d];
      }
      if (!best || distance > REUSE_FRAMES) {
        if (own.length < MAX_HEADS) own.push((best = new Head(file, fact, Math.max(0, t), library)));
        else best ??= free.reduce((a, b) => (Math.abs(a.distanceTo(t)) < Math.abs(b.distanceTo(t)) ? a : b), free[0]);
        if (!best) own.push((best = new Head(file, fact, Math.max(0, t), library)));     // every head is in this frame: one more
      }
      taken.add(best);
      return { native: await best.frameAt(t), width: fact.width, height: fact.height };
    },
    dispose() {
      for (const own of heads.values()) for (const head of own) head.ff.kill("SIGKILL");
      heads.clear();
    },
  };
}
