// The clips of the document a node becomes: their common base, a text, a box, a fill, a font's typography, and a
// media file placed on the timeline by `p.cut`.
import { bad, createId, finite, isObject, number, oneOf, optionalString, positiveSeconds, requireString, seconds } from "./params.mjs";

const DEFAULT_FONT_SIZE = 48, DEFAULT_FAMILY = "Inter", DEFAULT_INK = "#ffffff";
const TEXT_BOX_SHARE = 0.8;      // a text with no width wraps at this share of the scene
const OPEN_TYPE_TAG = /^[\x20-\x7e]{4}$/;
export const ZERO_RADIUS = { mixed: false, uniform: 0, tl: 0, tr: 0, br: 0, bl: 0 };
export const TIME_EPSILON = 1e-6;   // spans that meet within it abut, they do not overlap
const missing = (raw, field) => raw[field] === undefined || raw[field] === null;

/** A transform anchored at the top left corner: what a node placed by `x`, `y` has. */
export const topLeft = (x, y) => ({ x, y, scaleX: 1, scaleY: 1, rotation: 0, skewX: 0, skewY: 0, anchorX: 0, anchorY: 0, flipX: false, flipY: false });
const centred = (scene, scaleX, scaleY) => ({ ...topLeft(scene.width / 2, scene.height / 2), scaleX, scaleY, anchorX: 0.5, anchorY: 0.5 });

export const base = (name, size, transform, at, duration) => ({ id: createId(), name, transform, size, opacity: 1, blendMode: "normal", effects: [],
  timeRange: { start: at, duration }, animations: [], presetAnimations: [], mask: null, locked: false, hidden: false });

export function positive(verb, raw, field, fallback) {
  const value = number(verb, raw, field, fallback);
  if (!(value > 0)) throw bad(verb, field, "a positive number", raw[field] ?? null);
  return value;
}

// ---- fills

function stop(verb, raw, where) {
  if (!isObject(raw)) throw bad(verb, where, "must be an object with offset and color", raw ?? null);
  const { offset, color } = raw;
  if (typeof offset !== "number" || !Number.isFinite(offset)) throw bad(verb, `${where}.offset`, "must be a number from 0 to 1", offset ?? null);
  if (offset < 0 || offset > 1) throw bad(verb, `${where}.offset`, "must be a number from 0 to 1 (0.5 is halfway, not 50)", offset);
  if (typeof color !== "string" || color === "") throw bad(verb, `${where}.color`, "must be a CSS colour string", color ?? null);
  const opacity = raw.opacity ?? 1;
  if (typeof opacity !== "number" || !(opacity >= 0 && opacity <= 1)) throw bad(verb, `${where}.opacity`, "must be a number from 0 to 1", opacity);
  return { color, offset, opacity };
}

/** `fill`: a colour, or `{ kind: "linear" | "radial", angle, stops }`. */
export function fillOf(verb, raw, where, fallback) {
  const value = raw.fill;
  if (value === undefined || value === null) return { color: fallback, type: "solid" };
  if (typeof value === "string") {
    if (value === "") throw bad(verb, `${where}.fill`, "must be a CSS colour string", value);
    return { color: value, type: "solid" };
  }
  if (!isObject(value)) throw bad(verb, `${where}.fill`, "must be a colour string or a gradient object", value);
  if (value.kind !== "linear" && value.kind !== "radial") throw bad(verb, `${where}.fill.kind`, "must be one of linear, radial", value.kind ?? null);
  if (!Array.isArray(value.stops) || value.stops.length < 2) throw bad(verb, `${where}.fill.stops`, "must have at least two stops (one stop is a solid colour)", value.stops ?? null);
  const angle = value.angle ?? 0;
  if (typeof angle !== "number" || !Number.isFinite(angle)) throw bad(verb, `${where}.fill.angle`, "must be a number in degrees", angle);
  return { angle, gradientKind: value.kind, stops: value.stops.map((s, i) => stop(verb, s, `${where}.fill.stops[${i}]`)), type: "gradient" };
}

// ---- text

function typographyNumber(verb, field, value) {
  if (typeof value !== "number" || !Number.isFinite(value)) throw bad(verb, field, "must be a finite number", null);
  return value;
}
function typographyMap(verb, field, value) {
  if (!isObject(value)) throw bad(verb, field, "must be an object", null);
  const out = {};
  for (const [tag, raw] of Object.entries(value)) {
    if (!OPEN_TYPE_TAG.test(tag)) throw bad(verb, `${field}.${tag}`, "must use a four-character OpenType tag", null);
    if (field === "typography.features") {
      if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw > 4294967295) throw bad(verb, `${field}.${tag}`, "must be an unsigned integer", null);
      out[tag] = raw;
    } else out[tag] = typographyNumber(verb, `${field}.${tag}`, raw);
  }
  return out;
}
function bendOf(verb, value) {
  if (!isObject(value)) throw bad(verb, "typography.bend", "must be an object or null", null);
  const FIELDS = ["amplitude", "wavelength", "phase", "stretch"];
  for (const key of Object.keys(value)) if (!FIELDS.includes(key)) throw bad(verb, `typography.bend.${key}`, "is not a bend field", null);
  const bend = Object.fromEntries(FIELDS.map((key) => [key, typographyNumber(verb, `typography.bend.${key}`, value[key] ?? null)]));
  if (bend.wavelength <= 0) throw bad(verb, "typography.bend.wavelength", "must be positive", bend.wavelength);
  if (bend.stretch <= 0) throw bad(verb, "typography.bend.stretch", "must be positive", bend.stretch);
  return bend;
}

/** A text set in a font file of the project: its axes, features, script, direction, bend and how much is drawn. */
export function typographyOf(verb, value, assets) {
  if (value === undefined || value === null) return undefined;
  if (!isObject(value)) throw bad(verb, "typography", "must be an object", null);
  const FIELDS = ["fontAssetId", "fallback", "axes", "features", "script", "language", "direction", "bend", "drawProgress"];
  for (const key of Object.keys(value)) if (!FIELDS.includes(key)) throw bad(verb, `typography.${key}`, "is not a typography field", null);
  if (typeof value.fontAssetId !== "string" || value.fontAssetId.trim() === "") throw bad(verb, "typography.fontAssetId", "must be a nonempty font asset id", null);
  const asset = assets.find((a) => a.id === value.fontAssetId);
  if (!asset) throw bad(verb, "typography.fontAssetId", `is not in this document's asset list: ${value.fontAssetId}`, value.fontAssetId);
  if (asset.kind !== "font") throw bad(verb, "typography.fontAssetId", "must name a font asset", value.fontAssetId);
  const out = { fontAssetId: value.fontAssetId };
  if (value.fallback !== undefined) {      // fonts for the characters the first has not got, in the order they are tried
    if (!Array.isArray(value.fallback)) throw bad(verb, "typography.fallback", "must be a list of font asset ids", value.fallback);
    for (const id of value.fallback) {
      const font = assets.find((a) => a.id === id);
      if (!font || font.kind !== "font") throw bad(verb, "typography.fallback", "must name font assets of this document — the ids p.add() returned for font files", id ?? null);
    }
    if (value.fallback.length) out.fallback = [...value.fallback];
  }
  if (value.axes !== undefined) out.axes = typographyMap(verb, "typography.axes", value.axes);
  if (value.features !== undefined) out.features = typographyMap(verb, "typography.features", value.features);
  if (value.script !== undefined) {
    if (typeof value.script !== "string" || !/^[A-Za-z]{4}$/.test(value.script)) throw bad(verb, "typography.script", "must be an ISO 15924 tag", null);
    out.script = value.script;
  }
  if (value.language !== undefined) {
    if (typeof value.language !== "string" || value.language.trim() === "") throw bad(verb, "typography.language", "must be a nonempty string", null);
    out.language = value.language;
  }
  if (value.direction !== undefined) {
    if (value.direction !== "ltr" && value.direction !== "rtl") throw bad(verb, "typography.direction", "must be ltr or rtl", null);
    out.direction = value.direction;
  }
  if (value.bend !== undefined) out.bend = value.bend === null ? null : bendOf(verb, value.bend);
  if (value.drawProgress !== undefined) {
    const progress = typographyNumber(verb, "typography.drawProgress", value.drawProgress);
    if (progress < 0 || progress > 1) throw bad(verb, "typography.drawProgress", "must be from 0 to 1", progress);
    out.drawProgress = progress;
  }
  return out;
}

export function textParams(verb, raw, assets = []) {
  if (!missing(raw, "fill")) throw bad(verb, "fill", "is not a text field — text takes \"color\"", null);
  if (!missing(raw, "stroke")) throw bad(verb, "stroke", "is not a text field — text takes \"strokeWidth\" and \"strokeColor\"", null);
  const strokeWidth = number(verb, raw, "strokeWidth", 0);
  if (strokeWidth < 0) throw bad(verb, "strokeWidth", "a number at or above 0", raw.strokeWidth ?? null);
  return {
    text: requireString(verb, raw, "text"), at: seconds(verb, raw, "at"), duration: positiveSeconds(verb, raw, "duration"),
    x: missing(raw, "x") ? null : finite(verb, raw, "x"), y: missing(raw, "y") ? null : finite(verb, raw, "y"),
    width: missing(raw, "width") ? null : positive(verb, raw, "width", DEFAULT_FONT_SIZE), height: missing(raw, "height") ? null : positive(verb, raw, "height", DEFAULT_FONT_SIZE),
    fontFamily: optionalString(verb, raw, "fontFamily") ?? DEFAULT_FAMILY, fontSize: positive(verb, raw, "fontSize", DEFAULT_FONT_SIZE),
    fontWeight: positive(verb, raw, "fontWeight", 400), italic: raw.italic === true, letterSpacing: number(verb, raw, "letterSpacing", 0),
    lineHeight: positive(verb, raw, "lineHeight", 1.2), align: oneOf(verb, raw, "align", ["left", "center", "right"], "left"),
    color: optionalString(verb, raw, "color") ?? DEFAULT_INK, strokeColor: optionalString(verb, raw, "strokeColor"), strokeWidth,
    typography: typographyOf(verb, raw.typography, assets), count: countOf(verb, raw.count),
  };
}

/** `count`: the text shows a number, written as it is said here: `{ value?, decimals?, thousands?, prefix?, suffix? }`.
 *  The number is animated as `number`; the text given is what the node is named and measured by. */
function countOf(verb, raw) {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) throw bad(verb, "count", "must be an object { value?, decimals?, thousands?, prefix?, suffix? }", raw);
  for (const key of Object.keys(raw)) if (!["value", "decimals", "thousands", "prefix", "suffix"].includes(key)) throw bad(verb, `count.${key}`, "is not a count field — it takes value, decimals, thousands, prefix, suffix", null);
  const decimals = raw.decimals ?? 0;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 6) throw bad(verb, "count.decimals", "must be a whole number from 0 to 6", raw.decimals);
  for (const key of ["thousands", "prefix", "suffix"]) if (raw[key] !== undefined && typeof raw[key] !== "string") throw bad(verb, `count.${key}`, "must be a string", raw[key]);
  if (raw.value !== undefined && (typeof raw.value !== "number" || !Number.isFinite(raw.value))) throw bad(verb, "count.value", "must be a finite number", raw.value);
  return { value: raw.value ?? null, decimals, thousands: raw.thousands ?? "", prefix: raw.prefix ?? "", suffix: raw.suffix ?? "" };
}

/** A text with no box is centred in the scene, 80% of its width, and as tall as the scene below its top. */
export function textClip(scene, p) {
  const width = p.width ?? Math.round(scene.width * TEXT_BOX_SHARE);
  const x = p.x ?? Math.round((scene.width - width) / 2), y = p.y ?? 0;
  const height = p.height ?? Math.max(scene.height - y, p.fontSize * p.lineHeight);
  const clip = { ...base(p.text.split("\n")[0].slice(0, 40) || "Text", { width, height }, topLeft(x, y), p.at, p.duration), kind: "text", text: p.text,
    fontFamily: p.fontFamily, fontSize: p.fontSize, fontWeight: p.fontWeight, italic: p.italic, letterSpacing: p.letterSpacing, lineHeight: p.lineHeight,
    align: p.align, fill: { type: "solid", color: p.color }, stroke: { color: p.strokeColor ?? p.color, width: p.strokeWidth }, motion: null };
  if (p.typography !== undefined) clip.typography = p.typography;
  if (p.count !== undefined) clip.count = p.count;
  return clip;
}

// ---- boxes

export function rectParams(verb, raw) {
  if (!missing(raw, "stroke")) throw bad(verb, "stroke", "is not a rect field — a rect takes \"strokeWidth\" and \"strokeColor\"", null);
  const opacity = number(verb, raw, "opacity", 1);
  if (!(opacity >= 0 && opacity <= 1)) throw bad(verb, "opacity", "a number from 0 to 1", raw.opacity ?? null);
  const radius = number(verb, raw, "radius", 0);
  if (radius < 0) throw bad(verb, "radius", "a number at or above 0", raw.radius ?? null);
  const strokeWidth = number(verb, raw, "strokeWidth", 0);
  if (strokeWidth < 0) throw bad(verb, "strokeWidth", "a number at or above 0", raw.strokeWidth ?? null);
  const color = optionalString(verb, raw, "color") ?? DEFAULT_INK;
  return { at: seconds(verb, raw, "at"), duration: positiveSeconds(verb, raw, "duration"), x: number(verb, raw, "x", 0), y: number(verb, raw, "y", 0),
    width: positive(verb, raw, "width", 0), height: positive(verb, raw, "height", 0), color, fill: fillOf(verb, raw, verb, color), radius,
    strokeColor: optionalString(verb, raw, "strokeColor"), strokeWidth, opacity };
}

export function rectClip(p) {
  const r = p.radius;
  return { ...base("Rect", { width: p.width, height: p.height }, topLeft(p.x, p.y), p.at, p.duration), opacity: p.opacity, kind: "rect", fill: p.fill,
    stroke: { color: p.strokeColor ?? p.color, width: p.strokeWidth }, cornerRadius: { mixed: false, uniform: r, tl: r, tr: r, br: r, bl: r } };
}

export const groupClip = (name, start, duration, size) => ({ ...base(name, size, topLeft(0, 0), start, duration), kind: "group", children: [] });

// ---- a file on the timeline (p.cut)

/** How long a placed file plays: what was asked, cut to what is left of the file after its trim. */
function placedDuration(verb, asset, trimStart, asked) {
  if (asset.duration === null) return asked ?? 5;
  const left = asset.duration - trimStart;
  if (left <= 0) throw new Error(`${verb}: "trimStart" ${trimStart}s is at or past the end of asset "${asset.id}" (${asset.duration}s long)`);
  return asked === null ? left : Math.min(asked, left);
}

/** A sound or a picture that fills the scene, on the timeline from `at`. */
export function placedClip(verb, { asset, scene, at, duration: asked, trimStart, fit }) {
  const duration = placedDuration(verb, asset, trimStart, asked), trim = { start: trimStart, end: trimStart + duration };
  const playing = { assetId: asset.id, trim, volume: 1, muted: false, speed: 1, preservePitch: true };
  if (asset.kind === "audio") return { ...base(asset.name, { width: 0, height: 0 }, centred(scene, 1, 1), at, duration), kind: "audio", ...playing };
  const known = asset.width > 0 && asset.height > 0;
  const own = known ? { width: asset.width, height: asset.height } : { width: scene.width, height: scene.height };
  const ratios = [scene.width / own.width, scene.height / own.height];
  const scale = fit === "fill" ? 1 : fit === "cover" ? Math.max(...ratios) : Math.min(...ratios);
  const size = fit === "fill" ? { width: scene.width, height: scene.height } : own;
  return { ...base(asset.name, size, centred(scene, scale, scale), at, duration), kind: "media", ...playing, cornerRadius: { ...ZERO_RADIUS } };
}

// ---- tracks

export const clipEnd = (clip) => clip.timeRange.start + clip.timeRange.duration;
export const overlap = (a, b) => Math.min(a.start + a.duration, b.start + b.duration) - Math.max(a.start, b.start) > TIME_EPSILON;
const sameKind = (track, clip) => track.clips.every((c) => (c.kind === "audio") === (clip.kind === "audio"));   // sound and picture never share a track

function newTrack(scene, clips) {
  const names = new Set(scene.tracks.map((t) => t.name));
  let n = scene.tracks.length + 1;
  while (names.has(`Track ${n}`)) n++;
  return { id: createId(), name: `Track ${n}`, mode: "default", clips: [...clips], locked: false, hidden: false, muted: false, solo: false, volume: 1 };
}

/** Put a clip on the track asked for, on the first track free at its time, or on a new one. Returns the track's index. */
export function place(verb, scene, trackIndex, clip) {
  const insert = (track) => track.clips.splice(track.clips.filter((c) => c.timeRange.start <= clip.timeRange.start).length, 0, clip);
  if (trackIndex === null) {
    const free = scene.tracks.findIndex((t) => !t.locked && t.mode !== "sequential" && sameKind(t, clip) && !t.clips.some((c) => overlap(c.timeRange, clip.timeRange)));
    if (free !== -1) return insert(scene.tracks[free]), free;
    trackIndex = scene.tracks.length;
  }
  if (trackIndex === scene.tracks.length) return scene.tracks.push(newTrack(scene, [clip])) - 1;
  const track = scene.tracks[trackIndex];
  if (!track) throw new Error(`${verb}: "trackIndex" ${trackIndex} is out of range — the scene has ${scene.tracks.length} track(s)`);
  if (track.locked) throw new Error(`${verb}: track ${trackIndex} is locked`);
  if (!sameKind(track, clip)) throw new Error(`${verb}: track ${trackIndex} holds ${clip.kind === "audio" ? "visual" : "audio"} clips — audio and visual clips never share a track`);
  const other = track.clips.find((c) => overlap(c.timeRange, clip.timeRange));
  if (other) throw new Error(`${verb}: [${clip.timeRange.start}s, ${clipEnd(clip)}s] overlaps clip "${other.id}" ([${other.timeRange.start}s, ${clipEnd(other)}s]) on track ${trackIndex} — a track holds one clip per instant; use insert_ripple, another track, or another time`);
  return insert(track), trackIndex;
}
