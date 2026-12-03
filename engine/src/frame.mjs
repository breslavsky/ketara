// A frame: a box that lives on the timeline, holds its children in its own time, and may lay them out (a column,
// a row, a grid) or leave them where they are placed. It becomes a group clip with `frame` (ground, clipping,
// corners, a reveal), `autoLayout` and `layoutSizing`; the sizes a layout gives are worked out later, by layout.
import { bad, finite, number, optionalString } from "./params.mjs";
import { groupClip, topLeft } from "./clips.mjs";
import { compileFrameMotion } from "./motion.mjs";

const FIELDS = new Set(["kind", "name", "x", "y", "width", "height", "layout", "columns", "wrap", "gap", "rowGap", "padding", "align", "justify", "background",
  "radius", "clip", "reveal", "at", "duration", "children", "animate", "motion", "effects", "shadow", "motionBlur", "blendMode", "transition", "matte", "origin"]);
const MODES = ["none", "column", "row", "grid"], EDGES = ["left", "right", "top", "bottom", "center"], SIDES = ["top", "right", "bottom", "left"];

function choice(verb, field, value, fallback, options) {
  if (value === undefined) return fallback;
  if (!options.includes(value)) throw bad(verb, field, `must be ${options.join(", ")}`, value);
  return value;
}
/** A side of a box: pixels, or `fill` its parent, or `hug` its contents. */
function dimension(verb, node, axis, fallback) {
  const value = node[axis];
  if (value === "fill" || value === "hug") return { size: fallback, mode: value };
  const size = value === undefined ? fallback : finite(verb, node, axis);
  if (size <= 0) throw bad(verb, axis, "must be positive pixels, fill or hug", size);
  return { size, mode: "fixed" };
}
function nonnegative(verb, node, key, fallback = 0) {
  const value = number(verb, node, key, fallback);
  if (value < 0) throw bad(verb, key, "must be nonnegative", value);
  return value;
}
function paddingOf(verb, value) {
  if (value === undefined) return { top: 0, right: 0, bottom: 0, left: 0 };
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return { top: value, right: value, bottom: value, left: value };
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw bad(verb, "padding", "must be nonnegative pixels or sides", value);
  for (const key of Object.keys(value)) if (!SIDES.includes(key)) throw bad(verb, `padding.${key}`, "is not a side", null);
  return Object.fromEntries(SIDES.map((side) => [side, nonnegative(verb, value, side)]));
}

/** `reveal`: the frame uncovered from an edge, which is one more animation, of `revealProgress`. */
function revealOf(verb, node, duration, compiler) {
  const value = node.reveal;
  if (value === undefined) return { tracks: compiler.tracks(node, duration) };
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw bad(verb, "reveal", "must be {from, at?, duration?, easing?}", value);
  for (const key of Object.keys(value)) if (!["from", "at", "duration", "easing"].includes(key)) throw bad(verb, `reveal.${key}`, "is not a reveal field", null);
  const edge = choice(verb, "reveal.from", value.from, "center", EDGES);
  if (node.animate != null && !Array.isArray(node.animate)) throw bad(verb, "animate", "must be an array of animations", node.animate);
  const animation = { property: "revealProgress", from: 0, to: 1, at: value.at ?? 0, duration: value.duration ?? Math.min(1, duration), easing: value.easing ?? "ease-out" };
  return { edge, tracks: compiler.tracks({ ...node, animate: [...(Array.isArray(node.animate) ? node.animate : []), animation] }, duration) };
}

/** A picture laid out by its frame stands in a slot of its own: the slot is sized by the layout and moved by the
 *  node's animations, the picture fills it; only animations of the picture's effects stay on the picture. */
function mediaSlot(verb, raw, where, at, duration, w, h, localScene, compiler) {
  const fit = choice(verb, "fit", raw.fit, "contain", ["contain", "cover", "fill"]);
  const { animate, ...props } = raw, own = [], slots = [];
  if (Array.isArray(animate)) for (const a of animate) (a !== null && typeof a === "object" && !Array.isArray(a) && a.property === "effectParam" ? own : slots).push(a);
  const media = compiler.child({ ...props, x: 0, y: 0, width: w.size, height: h.size, at: 0, duration, fit: "fill", ...(own.length ? { animate: own } : {}) }, localScene, { at: 0, duration }, where);
  if (media.kind !== "media") throw new Error("frame media compiler returned a non-media clip");
  const slot = { ...groupClip(optionalString(verb, raw, "name") ?? media.name, at, duration, { width: w.size, height: h.size }),
    frame: { background: null, clip: true, radius: nonnegative(verb, raw, "radius") },
    autoLayout: { direction: "column", gap: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 }, align: "center", justify: "center" },
    layoutSizing: { width: w.mode, height: h.mode },
    children: [{ ...media, layoutFit: fit, layoutSizing: { width: "fill", height: "fill" } }],
    animations: compiler.tracks(Array.isArray(animate) ? { ...raw, animate: slots } : raw, duration) };
  if (media.motionBlur) { slot.motionBlur = media.motionBlur; slot.children[0] = { ...slot.children[0], motionBlur: null }; }
  return slot;
}

/** `span`: `{ at, duration }` of the frame; `compiler`: `{ child, tracks, mattes }` of the compose call. */
export function compileFrame(verb, scene, node, where, span, compiler) {
  for (const key of Object.keys(node)) if (!FIELDS.has(key)) throw bad(verb, `${where}.${key}`, "is not a frame field", null);
  const mode = choice(verb, "layout", node.layout, "column", MODES);
  if (mode === "none") for (const key of ["gap", "rowGap", "padding", "align", "justify", "wrap"]) if (node[key] !== undefined) throw bad(verb, key, "requires a frame layout", null);
  const width = dimension(verb, node, "width", scene.width), height = dimension(verb, node, "height", scene.height), padding = paddingOf(verb, node.padding);
  const localScene = { ...scene, width: width.size, height: height.size };
  if (!Array.isArray(node.children)) throw bad(verb, `${where}.children`, "must be nodes", node.children ?? null);
  const children = node.children.map((raw, i) => {
    const at_ = `${where}.children[${i}]`;
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw bad(verb, at_, "must be a node", raw);
    if (raw.transition != null) throw bad(verb, `${at_}.transition`, "requires a sequence", null);
    const at = nonnegative(verb, raw, "at"), duration = raw.duration === undefined ? span.duration - at : finite(verb, raw, "duration");
    if (duration <= 0 || at + duration > span.duration + 1e-6) throw bad(verb, at_, "must fit inside the frame's local lifetime", null);
    const life = { at: 0, duration: span.duration };
    if (mode === "none") return compiler.child({ ...raw, at, duration }, localScene, life, at_);
    // In a layout a child fills the frame's width unless it says otherwise; a text and a frame hug their height.
    const w = dimension(verb, { width: raw.width ?? "fill" }, "width", Math.max(1, width.size - padding.left - padding.right));
    const tall = raw.kind === "text" || raw.kind === "frame" ? "hug" : raw.kind === "media" ? "fill" : undefined;
    const h = dimension(verb, { height: raw.height ?? tall ?? height.size }, "height", Math.max(1, height.size - padding.top - padding.bottom));
    if (raw.kind === "media") return mediaSlot(verb, raw, at_, at, duration, w, h, localScene, compiler);
    const { width: _w, height: _h, ...props } = raw;
    const prepared = { ...props, at, duration, width: w.size, ...(raw.kind === "frame" ? { width: raw.width ?? "fill", height: raw.height ?? "hug" } : h.mode === "fixed" ? { height: h.size } : {}) };
    return { ...compiler.child(prepared, localScene, life, at_), layoutSizing: { width: w.mode, height: h.mode } };
  });
  compiler.mattes(node.children, children, `${where}.children`);
  const columns = mode === "grid" ? number(verb, node, "columns", 2) : undefined;
  if (columns !== undefined && (!Number.isInteger(columns) || columns < 1)) throw bad(verb, "columns", "must be a positive integer", columns);
  if (mode !== "grid" && node.columns !== undefined) throw bad(verb, "columns", "requires layout grid", null);
  if (node.wrap !== undefined && node.wrap !== true && node.wrap !== false) throw bad(verb, "wrap", "must be boolean", null);
  if (node.clip !== undefined && node.clip !== true && node.clip !== false) throw bad(verb, "clip", "must be boolean", null);
  const reveal = revealOf(verb, node, span.duration, compiler);
  let background = null;
  if (node.background !== undefined) {
    const rect = compiler.child({ kind: "rect", width: width.size, height: height.size, fill: node.background }, localScene, { at: 0, duration: span.duration }, `${where}.background`);
    if (rect.kind === "rect") background = rect.fill;
  }
  const frame = { background, clip: node.clip === true, radius: nonnegative(verb, node, "radius") };
  if (reveal.edge !== undefined) frame.reveal = reveal.edge;
  const layout = mode === "none" ? null : { direction: mode === "column" ? "column" : "row", gap: nonnegative(verb, node, "gap"), padding,
    align: choice(verb, "align", node.align, "start", ["start", "center", "end"]), justify: choice(verb, "justify", node.justify, "start", ["start", "center", "end", "space-between"]) };
  if (layout && columns !== undefined) layout.columns = columns;
  if (layout && node.wrap !== undefined) layout.wrap = node.wrap === true;
  if (layout && node.rowGap !== undefined) layout.rowGap = nonnegative(verb, node, "rowGap");
  const group = { ...groupClip(optionalString(verb, node, "name") ?? "Frame", span.at, span.duration, { width: width.size, height: height.size }),
    transform: topLeft(number(verb, node, "x", 0), number(verb, node, "y", 0)), frame, children, animations: reveal.tracks,
    layoutSizing: { width: width.mode, height: height.mode }, autoLayout: layout };
  if (node.origin === "center") group.transform = { ...group.transform, x: group.transform.x + width.size / 2, y: group.transform.y + height.size / 2, anchorX: 0.5, anchorY: 0.5 };
  else if (node.origin !== undefined && node.origin !== "top-left") throw bad(verb, "origin", "must be center or top-left", node.origin);
  compileFrameMotion(verb, node.motion, `${where}.motion`, group, node.children, scene.fps);
  return group;
}
