// Two more nodes as clips: a picture or a video in a box, and a vector path.
import { bad, createId, finite, number, optionalString, requireString } from "./params.mjs";
import { base, fillOf, positive, topLeft } from "./clips.mjs";

const FITS = ["width", "contain", "cover", "fill"];
const SUPPORTED = /^[MLHVCQZmlhvcqz0-9\s,.eE+-]+$/;
const missing = (raw, field) => raw[field] === undefined || raw[field] === null;

function pixels(verb, where, asset) {
  const { width, height } = asset;
  if (width === null || height === null || width <= 0 || height <= 0) throw bad(verb, where, `needs an asset with pixel dimensions, and "${asset.name}" reports none — re-import it so its width and height are probed`, null);
  return { width, height };
}

export function mediaParams(verb, where, node) {
  const fit = missing(node, "fit") ? "width" : requireString(verb, node, "fit");
  if (!FITS.includes(fit)) throw bad(verb, `${where}.fit`, `must be one of ${FITS.join(", ")}`, fit);
  const width = finite(verb, node, "width");
  if (!(width > 0)) throw bad(verb, `${where}.width`, "must be a positive number of pixels", width);
  const height = missing(node, "height") ? null : finite(verb, node, "height");
  if (height !== null && !(height > 0)) throw bad(verb, `${where}.height`, "must be a positive number of pixels", height);
  if (fit !== "width" && height === null) throw bad(verb, `${where}.height`, `must be stated for fit "${fit}", because that fit is about the box's shape — omit height (or use fit "width") to derive it from the picture`, null);
  const radius = number(verb, node, "radius", 0);
  if (radius < 0) throw bad(verb, `${where}.radius`, "must not be negative", radius);
  const trimStart = number(verb, node, "trimStart", 0);
  if (trimStart < 0) throw bad(verb, `${where}.trimStart`, "must not be negative", trimStart);
  return { assetId: requireString(verb, node, "assetId"), at: finite(verb, node, "at"), duration: finite(verb, node, "duration"), x: finite(verb, node, "x"), y: finite(verb, node, "y"),
    width, height, fit, radius, trimStart, muted: missing(node, "muted") ? true : node.muted === true, volume: number(verb, node, "volume", 1),
    name: typeof node.name === "string" && node.name.length > 0 ? node.name : null };
}

/** How the picture is scaled into its box. With no height the box takes the picture's own shape. */
function scaleOf(spec, size) {
  const boxW = spec.width, boxH = spec.height ?? size.height * spec.width / size.width;
  const sw = boxW / size.width, sh = boxH / size.height;
  if (spec.fit === "fill") return { scaleX: sw, scaleY: sh, boxW, boxH };
  const uniform = spec.fit === "cover" ? Math.max(sw, sh) : Math.min(sw, sh);
  return { scaleX: uniform, scaleY: uniform, boxW, boxH };
}
export const mediaScale = (verb, where, spec, asset) => { const s = scaleOf(spec, pixels(verb, where, asset)); return Math.min(s.scaleX, s.scaleY); };

/** The clip keeps the picture's own size and a scale; a picture larger than its box is cut to the box by a mask,
 *  which then carries the rounded corners. */
export function mediaClip(verb, where, spec, asset) {
  const size = pixels(verb, where, asset), { scaleX, scaleY, boxW, boxH } = scaleOf(spec, size), scale = Math.min(scaleX, scaleY);
  const spills = size.width * scale > boxW + 0.5 || size.height * scale > boxH + 0.5;
  const mask = spills ? { enabled: true, shape: "rectangle", x: size.width / 2, y: size.height / 2, width: boxW / scale, height: boxH / scale, rotation: 0,
    cornerRadius: spec.radius / scale, feather: 0, invert: false, d: null } : null;
  const r = mask ? 0 : spec.radius / scale;
  return { id: createId(), kind: "media", name: spec.name ?? asset.name, assetId: spec.assetId, timeRange: { start: spec.at, duration: spec.duration },
    trim: { start: spec.trimStart, end: spec.trimStart + spec.duration }, speed: 1, preservePitch: true, transform: { ...topLeft(spec.x, spec.y), scaleX, scaleY }, size,
    opacity: 1, blendMode: "normal", volume: spec.volume, muted: spec.muted, cornerRadius: { mixed: false, uniform: r, tl: r, tr: r, br: r, bl: r },
    effects: [], animations: [], presetAnimations: [], mask, locked: false, hidden: false };
}

/** The commands of a path and how many numbers it has; what is no path data is refused by name. */
function skeleton(verb, field, d) {
  if (d.trim() === "") throw bad(verb, field, "must be SVG path data, not empty", d);
  if (/[Aa]/.test(d)) throw bad(verb, field, "uses arcs (A), which cannot morph — export the shape as beziers", null);
  if (!SUPPORTED.test(d)) throw bad(verb, field, "holds characters outside M/L/H/V/C/Q/Z path data", null);
  const letters = (d.match(/[a-zA-Z]/g) ?? []).join("").toUpperCase();
  if (letters === "") throw bad(verb, field, "must start with a path command letter", null);
  return `${letters}:${(d.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).length}`;
}

export function pathParams(verb, where, node) {
  const d = requireString(verb, node, "d"), morphTo = optionalString(verb, node, "morphTo") ?? null;
  skeleton(verb, `${where}.d`, d);
  // Any path morphs into any other: written with the same commands they are blended number by number, otherwise
  // as outlines (morph.mjs). Both must be path data the engine reads.
  if (morphTo !== null) skeleton(verb, `${where}.morphTo`, morphTo);
  const width = positive(verb, node, "width", 1), height = positive(verb, node, "height", 1);
  let strokeColor = "#ffffff", strokeWidth = 0, cap = "butt";
  if (!missing(node, "stroke")) {
    const stroke = node.stroke;
    if (typeof stroke !== "object" || Array.isArray(stroke)) throw bad(verb, `${where}.stroke`, "must be an object { width, color?, cap? }", stroke);
    for (const key of Object.keys(stroke)) if (!["width", "color", "cap"].includes(key)) throw bad(verb, `${where}.stroke.${key}`, "is not a stroke field — a stroke takes width, color, cap", null);
    strokeWidth = positive(verb, stroke, "width", 1);
    strokeColor = optionalString(verb, stroke, "color") ?? "#ffffff";
    cap = stroke.cap ?? "butt";
    if (cap !== "butt" && cap !== "round") throw bad(verb, `${where}.stroke.cap`, "must be \"butt\" or \"round\"", stroke.cap);
  }
  const fill = missing(node, "fill") ? null : fillOf(verb, node, where, "#ffffff");
  if (fill === null && strokeWidth === 0) throw bad(verb, `${where}.fill`, "or a stroke is needed — a path with neither draws nothing", null);
  let dash = [];
  if (!missing(node, "dash")) {
    if (!Array.isArray(node.dash) || node.dash.some((n) => typeof n !== "number" || n < 0)) throw bad(verb, `${where}.dash`, "must be an array of non-negative numbers, in the path's own units", node.dash);
    dash = node.dash;
  }
  // `draw`: the share of the stroke's length that is drawn, from its start; animated as `drawProgress`
  let draw;
  if (!missing(node, "draw")) {
    draw = number(verb, node, "draw", 1);
    if (draw < 0 || draw > 1) throw bad(verb, `${where}.draw`, "must be from 0 to 1 — the share of the stroke that is drawn", node.draw);
    if (strokeWidth === 0) throw bad(verb, `${where}.draw`, "needs a stroke: it is the line that draws itself", null);
  }
  return { d, morphTo, x: number(verb, node, "x", 0), y: number(verb, node, "y", 0), width, height, fill, strokeColor, strokeWidth, cap, dash, draw };
}

export const pathClip = (spec, at, duration) => ({ ...base("Path", { width: spec.width, height: spec.height }, topLeft(spec.x, spec.y), at, duration), kind: "path",
  d: spec.d, morphTo: spec.morphTo, fill: spec.fill, stroke: { color: spec.strokeColor, width: spec.strokeWidth }, cap: spec.cap, dash: spec.dash,
  ...(spec.draw === undefined ? {} : { draw: spec.draw }) });
