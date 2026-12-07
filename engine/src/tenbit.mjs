// A window of a film rendered at 10 bits a channel. The canvas paints 8 bits, so the videos of the film never go
// through it: every frame is split into what is painted under the videos, what is painted over them, and for
// each video a stencil of where it shows (its box, its corners, the masks above it). The three kinds of planes go
// to ffmpeg, which decodes the video files at their own depth, puts each where the frame has it (moved, scaled,
// blurred), cuts it by its stencil and lays the two painted planes under and over. What the split cannot say
// exactly is refused by name (a video turned, in a group with an opacity, under a shader, between two things
// that overlap it), and the window is then painted whole in 8 bits and written with the same codec.
import { execFile, spawn } from "node:child_process";
import { constants, openSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { Socket } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

import { inputQueue } from "./ffmpeg.mjs";
import { HLG_PARAMS, HLG_TAGS, PQ_TO_HLG, TONE_MAP, hlgCube, paintedToHlg, transferOf } from "./colour.mjs";

const run = promisify(execFile);
const EPS = 1e-6, IDENTITY = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, TRANSPARENT = { type: "solid", color: "rgba(0,0,0,0)" }, WHITE = { type: "solid", color: "#ffffff" };
const BLURS = new Set(["blur", "layer-blur"]);

export class TenBitRefusal extends Error {
  constructor(reason) {
    super(`two-plane export refused: ${reason}`);
  }
}

// ---- a frame split into planes

/** parent after child, as a canvas multiplies. */
const mul = (p, c) => ({ a: p.a * c.a + p.c * c.b, b: p.b * c.a + p.d * c.b, c: p.a * c.c + p.c * c.d, d: p.b * c.c + p.d * c.d, e: p.a * c.e + p.c * c.f + p.e, f: p.b * c.e + p.d * c.f + p.f });
const disjoint = (a, b) => a.x1 <= b.x0 + EPS || b.x1 <= a.x0 + EPS || a.y1 <= b.y0 + EPS || b.y1 <= a.y0 + EPS;

function paintsVideo(items, w) {
  return items.some((item) => (item.kind === "group" || item.kind === "motion-blur" ? paintsVideo(item.children, w) : item.kind === "frame" && w.isVideo(w.slots.get(item)?.assetId)));
}
/** The path from the roots to `leaf` alone, with `leaf` replaced. */
function extract(items, leaf, replacement) {
  for (const item of items) {
    if (item === leaf) return [replacement];
    if (item.kind === "group" || item.kind === "motion-blur") {
      const children = extract(item.children, leaf, replacement);
      if (children.length > 0) return [{ ...item, children }];
    }
  }
  return [];
}
/** The tree with only the leaves `keep` takes; a group left empty goes. */
function prune(items, keep) {
  const out = [];
  for (const item of items) {
    if (item.kind === "group" || item.kind === "motion-blur") {
      const children = prune(item.children, keep);
      if (children.length > 0) out.push({ ...item, children });
    } else if (keep(item)) out.push(item);
  }
  return out;
}
/** A video lifted out of the frame: where it stands, its blur, and its stencil, the frame with the video alone as
 *  a white box under everything that cuts it. Or the reason it cannot be. */
function lift(item, slot, m, w, pure) {
  const who = `video clip ${item.clipId}`;
  if (!pure) return `${who} sits inside a group with opacity, effects or a blend mode`;
  if (Math.abs(m.b) > EPS || Math.abs(m.c) > EPS || m.a <= 0 || m.d <= 0) return `${who} is rotated, skewed or flipped`;
  let blur = 0;
  if (item.effects.length > 0) {       // the one effect ffmpeg does the same: one blur
    const params = item.effects[0].params, px = params.px ?? params.value;
    if (item.effects.length > 1 || !BLURS.has(item.effects[0].kind) || typeof px !== "number" || px < 0) return `${who} has effects (${item.effects.map((e) => e.kind).join(", ")})`;
    blur = px;
  }
  if (item.blendMode !== "normal") return `${who} uses blend mode ${item.blendMode}`;
  w.video.push({ clipId: item.clipId, assetId: slot.assetId, sourceTime: slot.time, x: m.e, y: m.f, width: m.a * item.width, height: m.d * item.height, blur: blur * m.a,
    matte: { ...w.list, background: TRANSPARENT, items: extract(w.list.items, item, { ...item, kind: "rect", fill: WHITE, stroke: null, radii: item.radii }) } });
  return null;
}
/** The leaves in the order they are painted. A video needs a place that can be said exactly, and above it only
 *  what moves it or cuts it: an opacity, an effect or a blend on a group works on the group's whole picture,
 *  which two planes cannot give. */
function walk(items, m, w, pure, unmasked) {
  for (const item of items) {
    if (item.matte && paintsVideo([item.matte.item], w)) return `clip ${item.clipId} is matted by a video`;
    if (item.kind === "adjustment") return `clip ${item.clipId} is an adjustment layer`;
    if (item.kind === "group" || item.kind === "motion-blur") {
      const error = walk(item.children, mul(m, item.transform), w, pure && item.kind === "group" && item.opacity >= 1 - EPS && item.effects.length === 0 && item.blendMode === "normal",
        unmasked && !item.mask && !item.matte);
      if (error) return error;
      continue;
    }
    const index = w.cursor++, placed = mul(m, item.transform), slot = item.kind === "frame" ? w.slots.get(item) : null;
    if (slot && w.isVideo(slot.assetId)) {
      const error = lift(item, slot, placed, w, pure);
      if (error) return error;
      w.videoOrder.push(index);
      // a whole, opaque, square video over the whole frame hides everything painted before it
      const r = item.radii, covers = item.opacity >= 1 - EPS && !item.mask && !item.matte && item.effects.length === 0 && Math.max(r.tl, r.tr, r.br, r.bl) <= EPS
        && placed.e <= EPS && placed.f <= EPS && placed.e + placed.a * item.width >= w.list.width - EPS && placed.f + placed.d * item.height >= w.list.height - EPS;
      if (unmasked && covers) w.occluder = index;
      if (w.firstVideo < 0) w.firstVideo = index;
      w.lastVideo = index;
      continue;
    }
    w.leafOrder.set(item, index);
    const xs = [placed.e, placed.e + placed.a * item.width, placed.e + placed.c * item.height, placed.e + placed.a * item.width + placed.c * item.height];
    const ys = [placed.f, placed.f + placed.b * item.width, placed.f + placed.d * item.height, placed.f + placed.b * item.width + placed.d * item.height];
    // a leaf with effects may paint outside its box (a blur, a shadow): its bounds are unknown
    w.leafBounds.set(item, item.effects.length > 0 ? null : { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
  }
  return null;
}
/** `{ video, under, over }` of a frame's list, or `{ reason }`. */
export function planFrame(list, slots, isVideo) {
  const w = { list, slots: new Map(slots.map((s) => [s.target, s])), isVideo, video: [], videoOrder: [], occluder: -1, firstVideo: -1, lastVideo: -1, leafOrder: new Map(), leafBounds: new Map(), cursor: 0 };
  if (list.background.type === "frame") return { reason: "scene background is media" };
  const error = walk(list.items, IDENTITY, w, true, true);
  if (error) return { reason: error };
  if (w.video.length === 0) return { video: [], under: list, over: { ...list, background: TRANSPARENT, items: [] } };
  if (w.occluder >= 0) {
    w.video = w.video.filter((_, k) => w.videoOrder[k] >= w.occluder);
    w.videoOrder = w.videoOrder.filter((order) => order >= w.occluder);
    for (const [leaf, index] of w.leafOrder) if (index < w.occluder) w.leafOrder.delete(leaf);
    w.firstVideo = w.occluder;
  }
  const box = (k) => ({ x0: w.video[k].x, y0: w.video[k].y, x1: w.video[k].x + w.video[k].width, y1: w.video[k].y + w.video[k].height });
  // A leaf painted between two videos goes over or under them all, which is the same picture only if it
  // touches none of those it jumps.
  const moved = new Map();
  for (const [leaf, index] of w.leafOrder) {
    if (index < w.firstVideo || index > w.lastVideo) continue;
    const bounds = w.leafBounds.get(leaf), between = { reason: `clip ${leaf.clipId} is painted between two video layers` };
    if (!bounds) return between;
    if (w.videoOrder.every((order, k) => order < index || disjoint(bounds, box(k)))) moved.set(leaf, "over");
    else if (w.videoOrder.every((order, k) => order > index || disjoint(bounds, box(k)))) moved.set(leaf, "under");
    else return between;
  }
  for (const [a, sideA] of moved) for (const [b, sideB] of moved) {
    if (sideA !== "under" || sideB !== "over" || w.leafOrder.get(a) < w.leafOrder.get(b)) continue;
    if (!disjoint(w.leafBounds.get(a), w.leafBounds.get(b))) return { reason: `clip ${a.clipId} is painted between two video layers` };
  }
  return { video: w.video,
    under: { ...list, items: prune(list.items, (leaf) => moved.get(leaf) === "under" || (w.leafOrder.get(leaf) ?? Infinity) < w.firstVideo) },
    over: { ...list, background: TRANSPARENT, items: prune(list.items, (leaf) => moved.get(leaf) === "over" || (w.leafOrder.get(leaf) ?? -1) > w.lastVideo) } };
}

// ---- the window's videos as stretches ffmpeg plays

const boxOf = (layer) => ({ x: layer.x, y: layer.y, width: Math.max(2, layer.width), height: Math.max(2, layer.height) });
/** A clip's frames in a row are one stretch while its file runs at one speed (measured on its second frame).
 *  The clips of a window stand in one order from the bottom up; frames that disagree are refused. */
export function planSegments(frames, fps, sourceOf) {
  const order = [], open = new Map(), done = [], step = 1 / fps;
  for (let i = 0; i < frames.length; i++) {
    let previousRank = -1;
    const seen = new Set();
    for (const [position, layer] of frames[i].video.entries()) {
      if (seen.has(layer.clipId)) return { reason: `clip ${layer.clipId} appears twice on one frame` };
      seen.add(layer.clipId);
      let rank = order.indexOf(layer.clipId);
      if (rank < 0) {
        rank = frames[i].video.slice(position + 1).map((l) => order.indexOf(l.clipId)).find((r) => r >= 0) ?? order.length;
        order.splice(rank, 0, layer.clipId);
      } else if (rank <= previousRank) return { reason: `video clips change stacking order at frame ${i} (${layer.clipId})` };
      previousRank = rank;
      const current = open.get(layer.clipId);
      if (current && current.lastIndex === i - 1) {
        const seg = current.seg;
        if (seg.boxes.length === 1) {
          const speed = Math.round(((layer.sourceTime - seg.sourceStart) / step) * 1e6) / 1e6;
          if (!(speed > 0) || !Number.isFinite(speed)) return { reason: `clip ${layer.clipId} runs backwards or stands still at frame ${i}` };
          seg.speed = speed;
        }
        if (Math.abs(layer.sourceTime - (seg.sourceStart + (i - seg.firstFrame) * step * seg.speed)) > step * 0.01) return { reason: `clip ${layer.clipId} changes speed at frame ${i}` };
        seg.boxes.push(boxOf(layer));
        seg.blurs.push(layer.blur);
        current.lastIndex = i;
        continue;
      }
      if (current) done.push(current.seg);
      const source = sourceOf(layer.assetId);
      open.set(layer.clipId, { lastIndex: i, seg: { clipId: layer.clipId, assetId: layer.assetId, file: source.file, sourceWidth: source.width, sourceHeight: source.height, firstFrame: i,
        sourceStart: layer.sourceTime, speed: 1, boxes: [boxOf(layer)], blurs: [layer.blur] } });
    }
  }
  for (const each of open.values()) done.push(each.seg);
  return { segments: done.sort((a, b) => order.indexOf(a.clipId) - order.indexOf(b.clipId) || a.firstFrame - b.firstFrame) };
}

// ---- the filter graph

const fmt = (n) => n.toFixed(6).replace(/\.?0+$/, ""), fmtG = (n) => n.toFixed(9).replace(/\.?0+$/, ""), evenUp = (n) => Math.ceil(n / 2) * 2;
const TO_709 = "scale=out_color_matrix=bt709:out_range=tv", TAGS_709 = "setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv";
const SHIFT_SCALE = 4096;

/** Values frame by frame as one expression of `t`: equal values in a row are one `between`, half a frame either
 *  side of the frame's moment, so a float time never falls between two. */
function series(values, firstFrame, fps) {
  if (values.every((v) => v === values[0])) return String(values[0]);
  const terms = [];
  let start = 0;
  for (let i = 1; i <= values.length; i++) {
    if (i < values.length && values[i] === values[start]) continue;
    terms.push(`between(t,${fmt((firstFrame + start - 0.5) / fps)},${fmt((firstFrame + i - 0.5) / fps)})*${values[start]}`);
    start = i;
  }
  return terms.join("+");
}
/** How a stretch is placed frame by frame. ffmpeg has no filter that scales and moves a picture by fractions of a
 *  pixel with values that change in time, so the placing is done by `v360` from flat to flat: a field of view
 *  that changes is a zoom about a fixed point of the source, on a canvas only as large as the clip ever needs;
 *  whole even pixels of the move are the overlay's, the fraction left a small convolution's. The source is
 *  padded by two pixels of its own edge so that its border is sampled as Skia samples it. */
function segmentGeometry(raw, width, height) {
  const maxW = Math.max(...raw.boxes.map((b) => b.width)), maxH = Math.max(...raw.boxes.map((b) => b.height));
  const prescale = maxW < raw.sourceWidth / 2 && maxH < raw.sourceHeight / 2 ? { width: evenUp(maxW), height: evenUp(maxH) } : null;
  const inner = prescale ?? { width: raw.sourceWidth, height: raw.sourceHeight }, S = { width: inner.width + 4, height: inner.height + 4 };
  const boxes = raw.boxes.map((b) => {
    const sx = b.width / inner.width, sy = b.height / inner.height;
    return { x: b.x - 2 * sx, y: b.y - 2 * sy, width: b.width + 4 * sx, height: b.height + 4 * sy };
  });
  const visible = boxes.map((b) => {
    const left = Math.min(Math.max(b.x, 0), width - 2), top = Math.min(Math.max(b.y, 0), height - 2);
    return { left, right: Math.max(left + 2, Math.min(b.x + b.width, width)), top, bottom: Math.max(top + 2, Math.min(b.y + b.height, height)) };
  });
  const at = Math.floor(boxes.length / 2), mid = boxes[at], seen = visible[at];
  const anchor = (pos, size, source, q, nudge) => (2 * (Math.min(source - 1, Math.max(1, Math.round(((q - pos) * source) / size))) - 0.5 + nudge)) / (source - 1) - 1;
  const hAnchor = anchor(mid.x, mid.width, S.width, (seen.left + seen.right) / 2, 0), vAnchor = anchor(mid.y, mid.height, S.height, (seen.top + seen.bottom) / 2, 0);
  const centre = (pos, size, source, offset) => pos + (((0.5 * offset + 0.5) * (source - 1) + 0.5) * size) / source;
  const centres = boxes.map((b) => ({ x: centre(b.x, b.width, S.width, hAnchor), y: centre(b.y, b.height, S.height, vAnchor) }));
  const canvasWidth = evenUp(2 * Math.max(...centres.map((c, i) => Math.max(c.x - visible[i].left, visible[i].right - c.x))) + 4);
  const canvasHeight = evenUp(2 * Math.max(...centres.map((c, i) => Math.max(c.y - visible[i].top, visible[i].bottom - c.y))) + 4);
  const aspect = boxes[0].height / boxes[0].width, uniform = boxes.every((b) => Math.abs(b.height / b.width - aspect) < 1e-9);
  const ratio = uniform ? (S.width * aspect * (S.height - 1)) / (S.height * (S.width - 1)) : 1, diagonal = Math.hypot(canvasWidth, canvasHeight);
  return { canvasWidth, canvasHeight, prescale, uniform, ihFov: 90, ivFov: (2 * Math.atan(ratio) * 180) / Math.PI,
    hOffset: anchor(mid.x, mid.width, S.width, (seen.left + seen.right) / 2, 0.001), vOffset: anchor(mid.y, mid.height, S.height, (seen.top + seen.bottom) / 2, 0.001) * ratio,
    placements: boxes.map((b, i) => {
      const aH = (canvasWidth * S.width) / (b.width * (S.width - 1)), aV = (canvasHeight * S.height) / (b.height * (S.height - 1));
      const px = centres[i].x - canvasWidth / 2, py = centres[i].y - canvasHeight / 2, ox = 2 * Math.floor(px / 2), oy = 2 * Math.floor(py / 2);
      return { ox, oy, fx: px - ox, fy: py - oy, hFov: (2 * Math.atan(aH) * 180) / Math.PI, vFov: (2 * Math.atan(aV * ratio) * 180) / Math.PI, dFov: (2 * Math.atan((aH * diagonal) / canvasWidth) * 180) / Math.PI };
    }) };
}
/** A bilinear move right by `fx` and down by `fy` as a kernel of whole numbers that add up to 4096. */
function shiftKernel(fx, fy, size) {
  const half = Math.floor(size / 2), kx = Math.floor(fx), ky = Math.floor(fy), ax = fx - kx, ay = fy - ky, cells = Array(size * size).fill(0);
  const put = (dx, dy, weight) => { cells[(half - dy) * size + (half - dx)] = Math.round(weight * SHIFT_SCALE); };
  put(kx + 1, ky + 1, ax * ay);
  put(kx, ky + 1, (1 - ax) * ay);
  put(kx + 1, ky, ax * (1 - ay));
  put(kx, ky, 0);
  cells[(half - ky) * size + (half - kx)] = SHIFT_SCALE - cells.reduce((a, b) => a + b, 0);
  return cells.join(" ");
}
/** The move for every plane: chroma is half the size and moves half as far; alpha moves with luma. */
function shiftOptions(p, separator) {
  const luma = shiftKernel(p.fx, p.fy, 5), chroma = shiftKernel(p.fx / 2, p.fy / 2, 3);
  return [`0m${separator}'${luma}'`, `1m${separator}'${chroma}'`, `2m${separator}'${chroma}'`, `3m${separator}'${luma}'`].join(separator === "=" ? ":" : ", ");
}

/** The ffmpeg call for a window: `{ args, commands }`; `commands` are files of timed commands by path. The graph
 *  goes as an argument, not as a file: the option that read it from a file is gone from newer ffmpeg. */
export function buildGraph(input) {
  const { width, height, fps, segments } = input, commands = new Map();
  const raw = (format) => ["-f", "rawvideo", "-pix_fmt", format, "-s", `${width}x${height}`, "-r", String(fps), ...inputQueue(4)];
  const args = ["-nostdin", "-v", "error", ...raw("rgba"), "-i", input.underFifo, ...raw("rgba"), "-i", input.overFifo];
  for (const fifo of input.matteFifos) args.push(...raw("gray"), "-i", fifo);
  for (const seg of segments) args.push(...(input.threads ? ["-threads", String(input.threads)] : []), "-ss", fmt(seg.sourceStart), "-t", fmt(((seg.boxes.length + 1) / fps) * seg.speed), "-i", seg.file);
  // The light of the file: in HLG what is painted and what is filmed in SDR are placed at the reference white and
  // an HDR video keeps its own; in SDR an HDR video is tone-mapped.
  const hlg = input.hdr === "hlg", painted = hlg ? paintedToHlg(input.cube) : TO_709;
  const light = (seg) => (hlg ? { hlg: "", pq: `${PQ_TO_HLG},`, sdr: `${paintedToHlg(input.cube)},` }[seg.light ?? "sdr"] : (seg.light ?? "sdr") === "sdr" ? "" : `${TONE_MAP},`);
  const firstSource = 2 + segments.length, chain = [`[0:v]${painted},format=yuv420p10le[b0]`];
  segments.forEach((seg, k) => {
    const geometry = segmentGeometry(seg, width, height), first = geometry.placements[0], when = (i) => fmt((seg.firstFrame + i - 0.5) / fps);
    // what changes from frame to frame is sent to the filters as commands at the frames' moments
    const moves = [];
    for (let i = 1; i < geometry.placements.length; i++) {
      const before = geometry.placements[i - 1], now = geometry.placements[i], changed = [];
      if (geometry.uniform) { if (fmtG(now.dFov) !== fmtG(before.dFov)) changed.push(`v360@v${k} d_fov ${fmtG(now.dFov)}`); }
      else {
        if (fmtG(now.hFov) !== fmtG(before.hFov)) changed.push(`v360@v${k} h_fov ${fmtG(now.hFov)}`);
        if (fmtG(now.vFov) !== fmtG(before.vFov)) changed.push(`v360@v${k} v_fov ${fmtG(now.vFov)}`);
      }
      if (shiftOptions(now, " ") !== shiftOptions(before, " ")) changed.push(shiftOptions(now, " ").split(", ").map((option) => `convolution@c${k} ${option}`).join(", "));
      if (changed.length) moves.push(`${when(i)} [enter] ${changed.join(", ")};`);
    }
    let sendGeometry = "";
    if (moves.length) {
      commands.set(`${input.commandDir}/geometry-${k}.cmd`, `${moves.join("\n")}\n`);
      sendGeometry = `,sendcmd=f=${input.commandDir}/geometry-${k}.cmd`;
    }
    let blur = "";
    if (seg.blurs.some((b) => b > 0)) {      // Skia blurs the placed clip, ffmpeg the source before it is placed: the radius in the source's pixels
      const S = geometry.prescale ?? { width: seg.sourceWidth, height: seg.sourceHeight }, sigmas = seg.boxes.map((b, i) => ({ h: (seg.blurs[i] * S.width) / b.width, v: (seg.blurs[i] * S.height) / b.height }));
      const lines = [], initial = `sigma=${fmt(sigmas[0].h)}:sigmaV=${fmt(sigmas[0].v)}:steps=2`;
      for (let i = 1; i < sigmas.length; i++) if (fmt(sigmas[i - 1].h) !== fmt(sigmas[i].h) || fmt(sigmas[i - 1].v) !== fmt(sigmas[i].v)) lines.push(`${when(i)} [enter] gblur@g${k} sigma ${fmt(sigmas[i].h)}, gblur@g${k} sigmaV ${fmt(sigmas[i].v)};`);
      if (lines.length) {
        commands.set(`${input.commandDir}/blur-${k}.cmd`, `${lines.join("\n")}\n`);
        blur = `,sendcmd=f=${input.commandDir}/blur-${k}.cmd,gblur@g${k}=${initial}`;
      } else blur = `,gblur=${initial}`;
    }
    const fov = geometry.uniform ? `d_fov=${fmtG(first.dFov)}` : `h_fov=${fmtG(first.hFov)}:v_fov=${fmtG(first.vFov)}`;
    const v360 = `v360@v${k}=input=flat:output=flat:ih_fov=${fmtG(geometry.ihFov)}:iv_fov=${fmtG(geometry.ivFov)}:${fov}:h_offset=${fmtG(geometry.hOffset)}:v_offset=${fmtG(geometry.vOffset)}:w=${geometry.canvasWidth}:h=${geometry.canvasHeight}:interp=linear:alpha_mask=1`;
    const shift = `convolution@c${k}=${shiftOptions(first, "=")}:0rdiv=${1 / SHIFT_SCALE}:1rdiv=${1 / SHIFT_SCALE}:2rdiv=${1 / SHIFT_SCALE}:3rdiv=${1 / SHIFT_SCALE}`;
    const retime = seg.speed === 1 ? "PTS-STARTPTS" : `(PTS-STARTPTS)/${fmt(seg.speed)}`, at = (pick) => series(geometry.placements.map(pick), seg.firstFrame, fps);
    chain.push(`[${firstSource + k}:v]setpts=${retime}+${fmt(seg.firstFrame / fps - 0.25 / fps)}/TB,${light(seg)}format=yuv420p10le${geometry.prescale ? `,scale=${geometry.prescale.width}:${geometry.prescale.height}:flags=lanczos` : ""}${blur}`
      + `,pad=iw+4:ih+4:2:2,fillborders=left=2:right=2:top=2:bottom=2:mode=smear,format=yuva420p10le${sendGeometry},${v360},${shift}[s${k}]`);
    chain.push(`color=c=black:s=${width}x${height}:r=${fps}:d=${fmt(input.frames / fps)},format=yuv420p10le[c${k}]`);
    chain.push(`[c${k}][s${k}]overlay=x='${at((p) => p.ox)}':y='${at((p) => p.oy)}':eof_action=pass:format=yuv420p10[p${k}]`);
    chain.push(`[${2 + k}:v]format=gray10le,split[my${k}][mc${k}]`);
    chain.push(`[mc${k}]scale=iw/2:ih/2:flags=bilinear[mch${k}]`);
    chain.push(`[my${k}][mch${k}]mergeplanes=0x001010:yuv420p10le[mask${k}]`);
    chain.push(`[b${k}][p${k}][mask${k}]maskedmerge[b${k + 1}]`);
  });
  chain.push(`[1:v]${painted},format=yuva420p10le[g]`);
  chain.push(`[b${segments.length}][g]overlay=format=yuv420p10,format=yuv420p10le,${hlg ? HLG_PARAMS : TAGS_709}[out]`);
  args.push(...(input.threads ? ["-filter_complex_threads", String(input.threads)] : []), "-filter_complex", chain.join(";"), "-map", "[out]", ...input.encoder,
    ...(hlg ? HLG_TAGS : ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]), "-movflags", "+faststart", "-y", input.out);
  return { args, commands };
}

// ---- the window

/** Bytes into a named pipe ffmpeg reads. Opened without waiting: until ffmpeg opens its end the open fails at
 *  once and is tried again, which keeps Node's few file threads free for the pipes ffmpeg is already reading. */
function fifoWriter(path, label, alive) {
  let socket = null;
  const ready = (async () => {
    for (;;) {
      try {
        socket = new Socket({ fd: openSync(path, constants.O_WRONLY | constants.O_NONBLOCK), readable: false, writable: true });
        socket.on("error", () => {});
        return socket;
      } catch (error) {
        if (error.code !== "ENXIO") throw error;
        if (!alive()) throw new Error(`${label}: ffmpeg exited before opening its input`);
        await new Promise((wake) => setTimeout(wake, 5));
      }
    }
  })();
  ready.catch(() => {});
  return {
    async write(bytes) {
      const stream = await ready;
      if (stream.destroyed) throw new Error(`${label}: ffmpeg closed its input`);
      if (stream.write(bytes)) return;
      await new Promise((done, fail) => {
        const end = (error) => { clearTimeout(timer); stream.off("drain", onDrain); stream.off("close", onClose); if (error) fail(error); else done(); };
        const onDrain = () => end(), onClose = () => end(new Error(`${label}: ffmpeg closed its input`)), timer = setTimeout(() => end(new Error(`${label}: consumer stalled for 30000 ms`)), 30000);
        stream.on("drain", onDrain);
        stream.on("close", onClose);
      });
    },
    async end() {
      const stream = socket ?? (await ready.catch(() => null));
      if (stream && !stream.destroyed) await new Promise((done) => stream.end(done));
    },
  };
}

/** `open(time, withVideo)`: a frame of the film opened (still.mjs `openFrame`); `encoder`: the codec's arguments.
 *  Throws `TenBitRefusal` when the window cannot be split exactly. */
export async function renderTenBitWindow({ dir, out, first, end, fps, width, height, threads, encoder, open, isVideo, sourceOf, onProgress, hdr = null }) {
  // every frame is planned before anything is started: a refusal costs no ffmpeg
  const planned = [];
  for (let i = first; i < end; i++) {
    const frame = await open(i / fps), plan = planFrame(frame.list, frame.slots, isVideo);
    if (plan.reason) throw new TenBitRefusal(`${plan.reason} (frame ${i})`);
    planned.push({ frame, plan });
  }
  if (planned.every((p) => p.plan.video.length === 0)) throw new TenBitRefusal("no video in this window");
  const found = planSegments(planned.map((p) => p.plan), fps, sourceOf);
  if (found.reason) throw new TenBitRefusal(found.reason);
  const segments = found.segments, work = await mkdtemp(join(tmpdir(), "pm-ten-bit-")), started = performance.now();
  const underFifo = join(work, "under.rgba"), overFifo = join(work, "over.rgba"), matteFifos = segments.map((_, k) => join(work, `matte-${k}.gray`));
  await mkdir(dirname(resolve(dir, out)), { recursive: true });
  let ff = null;
  try {
    await run("mkfifo", [underFifo, overFifo, ...matteFifos]);
    for (const seg of segments) seg.light = await transferOf(seg.file);
    const cube = join(work, "hlg.cube");
    if (hdr === "hlg") await writeFile(cube, hlgCube());
    const graph = buildGraph({ width, height, fps, frames: planned.length, underFifo, overFifo, matteFifos, commandDir: work, segments, out: resolve(dir, out), threads, encoder, hdr, cube });
    for (const [file, text] of graph.commands) await writeFile(file, text);
    onProgress?.(`[two-plane] ${segments.length} video segment(s), ${planned.length} frames at 10-bit`);
    ff = spawn("ffmpeg", graph.args, { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, SVT_LOG: process.env.SVT_LOG ?? "2" } });
    let said = "";
    ff.stderr.on("data", (chunk) => { said = (said + chunk.toString()).slice(-1200); });
    const encoded = new Promise((done, fail) => {
      ff.on("close", (code) => (code === 0 ? done() : fail(new Error(`two-plane ffmpeg exited ${code}: ${said}`))));
      ff.on("error", fail);
    });
    encoded.catch(() => {});
    const alive = () => ff.exitCode === null && ff.signalCode === null, pipes = [underFifo, overFifo, ...matteFifos].map((fifo, k) => fifoWriter(fifo, `two-plane plane ${k}`, alive));
    const blank = Buffer.alloc(width * height), problems = new Set();
    for (const [i, { frame, plan }] of planned.entries()) {
      const planes = [Buffer.from((await frame.compose(plan.under)).data()), Buffer.from((await frame.compose(plan.over)).data()), ...segments.map(() => blank)];
      for (const layer of plan.video) {
        const k = segments.findIndex((seg) => seg.clipId === layer.clipId && i >= seg.firstFrame && i < seg.firstFrame + seg.boxes.length);
        if (k < 0) throw new Error(`two-plane: no segment for ${layer.clipId} at frame ${i}`);
        const rgba = (await frame.compose(layer.matte)).data(), alpha = Buffer.alloc(rgba.length >> 2);
        for (let a = 0, j = 3; a < alpha.length; a++, j += 4) alpha[a] = rgba[j];
        planes[2 + k] = alpha;
      }
      for (const problem of frame.problems) problems.add(problem);
      try {
        await Promise.all(planes.map((plane, k) => pipes[k].write(plane)));
      } catch (error) {
        await encoded;       // what ffmpeg said is the better message
        throw error;
      }
      if (i > 0 && i % 240 === 0) onProgress?.(`${i}/${planned.length} frames, ${((performance.now() - started) / i).toFixed(1)} ms/frame`);
    }
    await Promise.all(pipes.map((pipe) => pipe.end()));
    await encoded;
    if (problems.size) throw new Error(`two-plane render reported problems:\n  ${[...problems].join("\n  ")}`);
    return { frames: planned.length, msPerFrame: (performance.now() - started) / planned.length };
  } finally {
    if (ff && ff.exitCode === null && ff.signalCode === null) ff.kill("SIGKILL");
    await rm(work, { recursive: true, force: true });
  }
}
