// A second pair of eyes for a film, measured on its frames and not guessed from what its script says: a text that
// never shows or never reaches a contrast it can be read at, one on the screen for less time than its words
// take, a stretch where a text goes dim, two texts on each other, and flashing that is a risk to photosensitive
// viewers. A text's contrast is the finished frame under its glyphs against the finished frame around them, so a
// mask, a fade, a layer on top or a shader all count. The rules and their numbers follow ultrafast's review pass
// (crates/ultrafast-render/src/review.rs, see ../SOURCE.json); the measuring is ours, on the engine's own frames.
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
const VISIBLE = 1.5, READABLE = 3.0;      // WCAG contrast ratios: under the first a text is not there, from the second it reads
// Held to agents' real films, where ultrafast's numbers named a dozen texts a film that read well: a
// muted label, a field's placeholder and a brand colour on its tint are meant to be quiet, and the lines of a
// card that stands for an app's screen are seen, not read through. So a text is hard to read under LEGIBLE for the
// film's own words and under FAINT for small ones, and only the film's own words are held to their reading time,
// when they have less than BRIEF of it. The film's own words are those of at least OWN of the frame's short side.
const LEGIBLE = 2.5, FAINT = 2.0, BRIEF = 0.6, OWN = 0.045;
const TRANSPARENT = { type: "solid", color: "rgba(0,0,0,0)" }, WHITE = { type: "solid", color: "#ffffff" };

const linear = Array.from({ length: 256 }, (_, c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
const luminance = (data, i) => 0.2126 * linear[data[i]] + 0.7152 * linear[data[i + 1]] + 0.0722 * linear[data[i + 2]];
const words = (text) => Math.max(1, text.trim().split(/\s+/).filter(Boolean).length);
/** Seconds a viewer needs to read a text: about 270 words a minute and a moment to find it. */
export const readingTime = (text) => 0.25 + 0.22 * words(text);

/** Every text of a list with the items it stands in, outermost first. */
function textsOf(items, path = []) {
  const out = [];
  for (const item of items) {
    if (item.kind === "text") out.push({ item, path });
    else if (item.kind === "group" || item.kind === "motion-blur") out.push(...textsOf(item.children, [...path, item]));
  }
  return out;
}
/** A list that paints one text alone, white and whole, where the frame has it: its ancestors keep their places
 *  and what they cut away, and lose what only tints (opacity, effects, blends). */
function alone(list, { item, path }) {
  let inner = { ...item, fill: WHITE, stroke: item.stroke ? { ...item.stroke, color: "#ffffff" } : null, opacity: 1, effects: [], blendMode: "normal", matte: null };
  for (const parent of [...path].reverse()) inner = { ...parent, children: [inner], opacity: 1, effects: [], blendMode: "normal", matte: null };
  return { ...list, background: TRANSPARENT, items: [inner] };
}

/** What every text of a frame looks like in it. `frame`: an opened frame (still.mjs); `pixels`: its finished
 *  picture as RGBA. Gives `[{ id, text, bounds, ink, contrast, mask }]`, `mask` the ink's pixels by their index. */
export async function probeTexts(frame, pixels, width, height) {
  const probes = [];
  for (const found of textsOf(frame.list.items)) {
    const canvas = await frame.compose(alone(frame.list, found)), alpha = canvas.getContext("2d").getImageData(0, 0, width, height).data;
    // the text's ink, every second pixel each way, and the box it takes
    let x0 = width, y0 = height, x1 = -1, y1 = -1;
    const ink = [];
    for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
      if (alpha[(y * width + x) * 4 + 3] < 128) continue;
      ink.push(y * width + x);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (ink.length < 8) continue;        // nothing of it is in the frame at this moment
    // the ground: what is around the glyphs, not under them, within a third of the text's height of its box
    const pad = Math.max(6, Math.round((y1 - y0) * 0.33)), ground = [];
    for (let y = Math.max(0, y0 - pad); y <= Math.min(height - 1, y1 + pad); y += 2) for (let x = Math.max(0, x0 - pad); x <= Math.min(width - 1, x1 + pad); x += 2) {
      if (alpha[(y * width + x) * 4 + 3] < 16) ground.push(luminance(pixels, (y * width + x) * 4));
    }
    // Ink at its mean (the eye takes scanlines and dots of a print together), ground at its median (a stray
    // highlight beside the type does not count).
    const mean = ink.reduce((sum, i) => sum + luminance(pixels, i * 4), 0) / ink.length;
    ground.sort((a, b) => a - b);
    const around = ground.length ? ground[ground.length >> 1] : mean;
    probes.push({ id: found.item.clipId, text: found.item.counts ?? found.item.text, bounds: [x0, y0, x1, y1], ink: ink.length, mask: ink, size: found.item.fontSize,
      contrast: (Math.max(mean, around) + 0.05) / (Math.min(mean, around) + 0.05) });
  }
  return probes;
}

/** The mean luminance of a picture, from some twenty thousand of its pixels. */
export function meanLuminance(pixels) {
  const n = pixels.length / 4, step = Math.max(1, Math.floor(n / 20000));
  let sum = 0, count = 0;
  for (let i = 0; i < n; i += step) {
    sum += luminance(pixels, i * 4);
    count++;
  }
  return sum / Math.max(1, count);
}

function iou(a, b) {
  const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), shared = w * h;
  const area = (r) => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
  return shared / Math.max(1e-6, area(a) + area(b) - shared);
}
/** Pairs of texts that stand on each other in one frame: both read, and a good part of the smaller's ink is the
 *  other's too. Copies of one text laid on each other (a shadow, an outline) are one text. */
export function overlapsOf(probes) {
  const out = [];
  for (let i = 0; i < probes.length; i++) for (let j = i + 1; j < probes.length; j++) {
    const a = probes[i], b = probes[j];
    if (a.contrast < READABLE || b.contrast < READABLE || (a.text === b.text && iou(a.bounds, b.bounds) > 0.6)) continue;
    const [small, big] = a.mask.length < b.mask.length ? [a, b] : [b, a], has = new Set(big.mask);
    if (small.mask.filter((p) => has.has(p)).length > 0.03 * small.mask.length) out.push([b.id, a.id]);      // the one drawn later first: it is the one that covers
  }
  return out;
}

/** The longest stretch of samples that hold, as `[from, to]`. */
function longestRun(samples, step) {
  let best = null, start = null, last = 0;
  for (const [t, ok] of [...samples, [Infinity, false]]) {
    if (ok) {
      start ??= t;
      last = t;
    } else if (start !== null) {
      if (!best || last - start > best[1] - best[0]) best = [start, last];
      start = null;
    }
  }
  return best && [best[0], best[1] + step];
}
/** Stretches of at least `min` seconds where the samples hold. */
function spans(samples, step, min) {
  const out = [];
  let start = null, last = 0;
  for (const [t, bad] of [...samples, [Infinity, false]]) {
    if (bad) {
      start ??= t;
      last = t;
    } else if (start !== null) {
      if (last + step - start >= min - 1e-9) out.push([start, last + step]);
      start = null;
    }
  }
  return out;
}
const r2 = (v) => Math.round(v * 100) / 100;

/** What was measured, judged. `samples`: `[{ time, probes, overlaps }]` every `step` seconds; `lumas`: the mean
 *  luminance of every frame, in order; `fps`. Gives the findings in the order they come in the film. */
export function judge({ samples, lumas, fps, step, short = 1080 }) {
  const issues = [];
  const push = (severity, kind, text, from, to, message) => issues.push({ severity, kind, text, from: r2(from), to: r2(to), message });
  // A text is its words: the copies a motion blur draws of it, a copy a move makes of its scene and the same line
  // set again later are one text to whoever reads it, at each moment as clear as its clearest copy.
  const per = new Map();
  for (const { time, probes } of samples) {
    for (const p of probes) {
      if (!per.has(p.text)) per.set(p.text, new Map());
      const at = per.get(p.text);
      if (!at.has(time) || at.get(time).contrast < p.contrast) at.set(time, p);
    }
  }
  for (const seen of per.values()) {
    const own = [...seen];
    const text = own[0][1].text, label = text.length > 40 ? `"${text.slice(0, 40)}…"` : `"${text}"`;
    const best = own.reduce((max, [, p]) => Math.max(max, p.contrast), 1), first = own[0][0], last = own.at(-1)[0] + step;
    const large = own.some(([, p]) => p.size >= OWN * short), legible = large ? LEGIBLE : FAINT;
    if (best < VISIBLE) {
      push(large ? "warning" : "info", "never_visible", text, first, last, `${label} never shows in the finished picture (fine if it only cuts or feeds something else)`);
      continue;
    }
    if (best < legible) {
      push("warning", "low_contrast", text, first, last, `${label} never reaches a contrast it can be read at (best ${best.toFixed(1)}:1, 3:1 or more reads well): make it darker or lighter, or put a panel behind it`);
      continue;
    }
    const run = longestRun(own.map(([t, p]) => [t, p.contrast >= legible]), step), need = readingTime(text);
    if (large && run && run[1] - run[0] < need * BRIEF - 1e-9)
      push(words(text) <= 2 ? "info" : "warning", "too_brief", text, run[0], run[1], `${label} can be read for ${(run[1] - run[0]).toFixed(1)} s; ${words(text)} word(s) need about ${need.toFixed(1)} s`);
    // stretches where it is there and cannot be read, a fade in or out left aside unless it drags
    for (const [a, b] of spans(own.map(([t, p]) => [t, p.contrast >= VISIBLE && p.contrast < legible]), step, 0.6)) {
      const before = own.filter(([t]) => t < a - 1e-9).at(-1)?.[1].contrast, after = own.find(([t]) => t >= b - 1e-9)?.[1].contrast;
      if ((before === undefined || before < VISIBLE || after === undefined || after < VISIBLE) && b - a < 1.2) continue;
      const worst = own.filter(([t]) => t >= a && t < b).reduce((min, [, p]) => Math.min(min, p.contrast), Infinity);
      push("warning", "low_contrast", text, a, b, `${label} is hard to read here (down to ${worst.toFixed(1)}:1)`);
    }
  }
  // Two texts on each other for a second and a half or more: texts that cross in a transition are not a collision.
  const pairs = new Map(), names = new Map(samples.flatMap(({ probes }) => probes.map((p) => [p.id, p.text])));
  for (const { time, overlaps } of samples) for (const pair of overlaps) {
    const key = pair.join(" ");
    if (!pairs.has(key)) pairs.set(key, []);
    pairs.get(key).push(time);
  }
  for (const [key, times] of pairs) {
    const [a, b] = key.split(" ");
    for (const [from, to] of spans(samples.map(({ time }) => [time, times.includes(time)]), step, 1.5))
      push("warning", "overlap", names.get(a), from, to, `"${String(names.get(a)).slice(0, 40)}" and "${String(names.get(b)).slice(0, 40)}" stand on each other`);
  }
  // Flashing (WCAG 2.3.1): more than three pairs of opposite changes of a tenth or more in the frame's mean
  // luminance, the darker state under 0.8, within any one second.
  const turns = [];
  let lo = lumas[0] ?? 0, hi = lo, dir = 0;
  for (let i = 1; i < lumas.length; i++) {
    const l = lumas[i];
    if (dir === 1 && l > hi) hi = l;
    else if (dir === -1 && l < lo) lo = l;
    else if (dir !== -1 && hi - l >= 0.1 && l < 0.8) { dir = -1; lo = l; turns.push(i); }
    else if (dir !== 1 && l - lo >= 0.1 && lo < 0.8) { dir = 1; hi = l; turns.push(i); }
    else if (dir === 0) { lo = Math.min(lo, l); hi = Math.max(hi, l); }
  }
  const window = Math.round(fps), flashes = [];
  for (let i = 0, j = 0; i < turns.length; i++) {
    while (turns[i] - turns[j] >= window) j++;
    if (Math.ceil((i - j) / 2) > 3) flashes.push(turns[i]);
  }
  if (flashes.length) push("error", "flashing", "", Math.max(0, flashes[0] / fps - 1), flashes.at(-1) / fps, "more than 3 flashes a second: a risk of seizures for photosensitive viewers (WCAG 2.3.1); slow them or soften them");
  return issues.sort((a, b) => a.from - b.from);
}

/** The whole film looked at: every frame drawn for its luminance, every `step` seconds its texts measured.
 *  `open(time)`: a frame of the film opened (still.mjs `openFrame`). */
export async function reviewFilm({ fps, duration, width, height, open, step = 0.1 }) {
  const total = Math.round(duration * fps), started = performance.now();
  const { samples, lumas } = await measureFrames({ fps, width, height, open, step, first: 0, end: total });
  return { ...judged({ samples, lumas, fps, step, short: Math.min(width, height) }), frames: total, seconds: r2((performance.now() - started) / 1000) };
}
/** The findings of a film's measures, with how many texts it has. */
export function judged({ samples, lumas, fps, step = 0.1, short }) {
  const every = Math.max(1, Math.round(step * fps));
  return { issues: judge({ samples, lumas, fps, step: every / fps, short }), texts: new Set(samples.flatMap(({ probes }) => probes.map((p) => p.text))).size };
}
// A frame is painted on canvases whose memory is Skia's and not the JavaScript heap's: nothing tells the collector
// that it grows, and a film of many nested boxes kept some 450 MB a frame until its process had tens of gigabytes
// (four parts of a 20 s film froze a machine of 24 GB). The collector is run by hand after every frame, and one
// turn of the event loop lets the canvases' finalizers free what it found.
let collect = null;
async function release() {
  if (collect === null) {
    try {
      setFlagsFromString("--expose-gc");
      collect = runInNewContext("gc");
    } catch {
      collect = false;
    }
  }
  if (collect) collect();
  await new Promise((turn) => setImmediate(turn));
}

/** The frames `first` to `end` measured: every frame's luminance, and its texts every `step` seconds of the film
 *  (counted from the film's start, so parts measured apart join into what the whole would give). */
export async function measureFrames({ fps, width, height, open, step = 0.1, first, end }) {
  const every = Math.max(1, Math.round(step * fps)), samples = [], lumas = [];
  for (let f = first; f < end; f++) {
    const frame = await open(f / fps), canvas = await frame.compose(frame.list), pixels = canvas.getContext("2d").getImageData(0, 0, width, height).data;
    lumas.push(meanLuminance(pixels));
    if (f % every === 0) {
      const probes = await probeTexts(frame, pixels, width, height);
      samples.push({ time: f / fps, overlaps: overlapsOf(probes), probes: probes.map(({ mask: _mask, ...rest }) => rest) });
    }
    await release();
  }
  return { samples, lumas };
}
