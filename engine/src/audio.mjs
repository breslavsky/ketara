// The sound of a film: every file with sound decoded once to 48 kHz stereo floats, and the film mixed from them,
// clip by clip and track by track: a clip's volume from its keyframes and its fades (in blocks of 128 samples),
// its speed by reading the file faster with straight lines between samples, a track's volume, mute and solo.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { clipSegments, evalKeyframes, segmentValueAt } from "./evaluate.mjs";

const run = promisify(execFile);
export const SAMPLE_RATE = 48000, CHANNELS = 2;
const GAIN_BLOCK = 128;

/** A file's whole sound as two planes of floats; null for a file with no sound, which is no error. */
async function decode(file) {
  const probed = await run("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_type", "-of", "csv=p=0", file], { encoding: "utf8" });
  if (!probed.stdout.trim()) return null;
  const { stdout: raw } = await run("ffmpeg", ["-nostdin", "-v", "error", "-i", file, "-f", "f32le", "-ar", String(SAMPLE_RATE), "-ac", String(CHANNELS), "pipe:1"],
    { encoding: "buffer", maxBuffer: 4 * 1024 * 1024 * 1024 });
  const interleaved = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4), frames = interleaved.length / CHANNELS;
  const planes = [new Float32Array(frames), new Float32Array(frames)];
  for (let i = 0; i < frames; i++) {
    planes[0][i] = interleaved[i * 2];
    planes[1][i] = interleaved[i * 2 + 1];
  }
  return planes;
}

/** `file(asset)`: where an asset's file is. Gives `mix(start, frameCount)`: the film's sound from `start` seconds
 *  as two planes, or null when nothing sounds there. */
export function createMixer(doc, file) {
  const sounds = new Map(), assets = new Map(doc.assets.map((asset) => [asset.id, asset])), scenes = new Map(doc.scenes.map((scene) => [scene.id, scene]));
  const pcm = (asset) => {
    if (asset.kind !== "video" && asset.kind !== "audio") return null;
    if (!sounds.has(asset.id)) sounds.set(asset.id, decode(file(asset)));
    return sounds.get(asset.id);
  };
  const zero = (frames) => [new Float32Array(frames), new Float32Array(frames)];

  async function mixScene(scene, start, frameCount, visiting) {
    if (frameCount <= 0) return null;
    const windowEnd = start + frameCount / SAMPLE_RATE, tracks = scene.tracks.filter((track) => !track.hidden), anySolo = tracks.some((track) => track.solo);
    let master = null;
    for (const track of tracks) {
      const trackGain = Math.max(0, track.volume);
      if (track.muted || (anySolo && !track.solo) || trackGain <= 0) continue;
      let bus = null;
      for (const clip of track.clips) {
        const clipStart = clip.timeRange.start;
        if (clip.hidden || !(clipStart <= windowEnd && clipStart + Math.max(clip.timeRange.duration, 0) >= start)) continue;
        if (clip.kind === "scene") {      // a scene inside the scene sounds too, unless it holds itself
          const ref = scenes.get(clip.sceneId), segStart = Math.max(start, clipStart, 0), segEnd = Math.min(windowEnd, clipStart + clip.timeRange.duration, scene.duration);
          const segFrames = Math.min(frameCount, Math.round((segEnd - segStart) * SAMPLE_RATE));
          if (!ref || visiting.has(clip.sceneId) || segEnd - segStart <= 1e-9 || segFrames <= 0) continue;
          visiting.add(clip.sceneId);
          const sub = await mixScene(ref, segStart - clipStart, segFrames, visiting);
          visiting.delete(clip.sceneId);
          if (!sub) continue;
          bus ??= zero(frameCount);
          const offset = Math.round((segStart - start) * SAMPLE_RATE);
          for (let c = 0; c < CHANNELS; c++) for (let k = 0; k < segFrames && offset + k < frameCount; k++) bus[c][offset + k] += sub[c][k];
          continue;
        }
        if ((clip.kind !== "media" && clip.kind !== "audio") || clip.muted) continue;
        const volumeTrack = clip.animations.find((each) => each.property === "volume" && each.keyframes.length > 0) ?? null, asset = assets.get(clip.assetId);
        if ((!volumeTrack && clip.volume <= 0) || !asset) continue;
        const speed = clip.speed, trimSpan = clip.trim.end > clip.trim.start ? (clip.trim.end - clip.trim.start) / speed : Infinity;
        const segStart = Math.max(start, clipStart, 0), segEnd = Math.min(windowEnd, clipStart + Math.min(clip.timeRange.duration, trimSpan), scene.duration);
        const segFrames = Math.min(frameCount, Math.round((segEnd - segStart) * SAMPLE_RATE));
        if (segEnd - segStart <= 1e-9 || segFrames <= 0) continue;
        const planes = await pcm(asset), first = Math.round((clip.trim.start + speed * (segStart - clipStart)) * SAMPLE_RATE);
        if (!planes || first >= planes[0].length) continue;
        bus ??= zero(frameCount);
        const offset = Math.round((segStart - start) * SAMPLE_RATE), segments = clip.presetAnimations.length ? clipSegments(clip.presetAnimations, clip.timeRange.duration).filter((seg) => seg.property === "volume") : [];
        const localBase = segStart - clipStart, length = planes[0].length - first;
        for (let f = 0; f < segFrames && offset + f < frameCount; f += GAIN_BLOCK) {
          const n = Math.min(GAIN_BLOCK, segFrames - f, frameCount - offset - f), localMid = localBase + (f + n / 2) / SAMPLE_RATE;
          const keyed = volumeTrack ? evalKeyframes(volumeTrack.keyframes, localMid) : null;
          let gain = Math.max(0, typeof keyed === "number" && Number.isFinite(keyed) ? keyed : clip.volume);
          for (const seg of segments) gain *= segmentValueAt(seg, localMid, clip.size.width, clip.size.height);
          if (!(gain > 0)) continue;
          for (let c = 0; c < CHANNELS; c++) {
            const dst = bus[c], plane = planes[c];
            for (let k = 0; k < n; k++) {
              const pos = (f + k) * speed, si = Math.floor(pos);
              if (si >= length) break;
              const s0 = plane[first + si];
              dst[offset + f + k] += (speed === 1 ? s0 : s0 + ((si + 1 < length ? plane[first + si + 1] : s0) - s0) * (pos - si)) * gain;
            }
          }
        }
      }
      if (!bus) continue;
      master ??= zero(frameCount);
      for (let c = 0; c < CHANNELS; c++) for (let k = 0; k < frameCount; k++) master[c][k] += bus[c][k] * trackGain;
    }
    return master;
  }
  const scene = doc.scenes.find((each) => each.id === doc.activeSceneId) ?? doc.scenes[0];
  return { mix: (start, frameCount) => mixScene(scene, start, frameCount, new Set([scene.id])) };
}
