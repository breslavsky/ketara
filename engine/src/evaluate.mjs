// A clip at a moment: every property a frame is drawn from, read from the clip and its keyframes at the clip's
// own time, then moved by its preset animations (fade, slide, grow...). Nothing here draws.
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function bezierAt(t, p1, p2) {
  const o = 1 - t;
  return 3 * o * o * t * p1 + 3 * o * t * t * p2 + t * t * t;
}
/** y of the CSS cubic-bezier at x: Newton first, bisection when the slope is flat. */
function solveBezier(x1, y1, x2, y2, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const err = bezierAt(t, x1, x2) - x;
    if (Math.abs(err) < 1e-5) return bezierAt(t, y1, y2);
    const o = 1 - t, d = 3 * o * o * x1 + 6 * o * t * (x2 - x1) + 3 * t * t * (1 - x2);
    if (Math.abs(d) < 1e-6) break;
    t = Math.min(1, Math.max(0, t - err / d));
  }
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) {
    t = (lo + hi) / 2;
    if (bezierAt(t, x1, x2) < x) lo = t;
    else hi = t;
  }
  return bezierAt(t, y1, y2);
}
/** Four arcs that land: the CSS ease-out bounce. */
function bounce(p) {
  const u = clamp01(p), n1 = 7.5625, d1 = 2.75;
  if (u < 1 / d1) return n1 * u * u;
  if (u < 2 / d1) return n1 * (u - 1.5 / d1) ** 2 + 0.75;
  if (u < 2.5 / d1) return n1 * (u - 2.25 / d1) ** 2 + 0.9375;
  return n1 * (u - 2.625 / d1) ** 2 + 0.984375;
}
export function applyEasing(easing, u) {
  switch (easing.kind) {
    case "linear": return u;
    case "hold": return 0;
    case "steps": return easing.count > 0 ? Math.min(1, Math.floor(u * easing.count) / easing.count) : u;
    case "cubic-bezier": return solveBezier(easing.x1, easing.y1, easing.x2, easing.y2, u);
    case "bounce": return bounce(u);
  }
}

/** `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa` as `[r, g, b, a]`, a from 0 to 1; null for anything else. */
export function parseHex(s) {
  if (typeof s !== "string" || s.length < 4 || s[0] !== "#") return null;
  const hex = s.slice(1), short = hex.length === 3 || hex.length === 4;
  if (!short && hex.length !== 6 && hex.length !== 8) return null;
  const part = (i) => parseInt(short ? hex[i] + hex[i] : hex.slice(i * 2, i * 2 + 2), 16);
  const out = [part(0), part(1), part(2), (short ? hex.length === 4 : hex.length === 8) ? part(3) : 255];
  if (out.some(Number.isNaN)) return null;
  out[3] /= 255;
  return out;
}
const hex2 = (n) => Math.round(Math.min(Math.max(n, 0), 255)).toString(16).padStart(2, "0");
function mixColors(a, b, u) {
  const from = parseHex(a), to = parseHex(b);
  if (!from || !to) return u < 1 ? a : b;
  const c = from.map((v, i) => v + (to[i] - v) * u), rgb = `#${hex2(c[0])}${hex2(c[1])}${hex2(c[2])}`;
  return c[3] >= 1 ? rgb : `${rgb}${hex2(c[3] * 255)}`;
}

/** Keyframes in order of time, read at `t`: held before the first and after the last, eased between. */
export function evalKeyframes(kfs, t) {
  const n = kfs.length;
  if (n === 0) return null;
  if (n === 1 || t <= kfs[0].time) return kfs[0].value;
  if (t >= kfs[n - 1].time) return kfs[n - 1].value;
  let i = 0;
  while (i + 1 < n && kfs[i + 1].time <= t) i++;
  const a = kfs[i], b = kfs[i + 1], span = b.time - a.time, e = applyEasing(a.easing, span > 1e-9 ? (t - a.time) / span : 1);
  if (typeof a.value === "number" && typeof b.value === "number") return a.value + (b.value - a.value) * e;
  if (typeof a.value === "string" && typeof b.value === "string") return mixColors(a.value, b.value, e);
  return e < 1 ? a.value : b.value;
}

// ---- preset animations: a clip coming in or going out

const channel = (property, apply, unit, enter, exit, neutral) => ({ property, apply, unit, enter, exit, neutral });
const fadeOut = channel("opacity", "multiply", "value", 0, 0, 1);
const textPreset = (textMode) => ({ textMode, channels: [channel("textProgress", "set", "value", 0, 0, 1)] });
export const PRESETS = {
  fade: { textMode: null, channels: [fadeOut] },
  volume: { textMode: null, channels: [channel("volume", "multiply", "value", 0, 0, 1)] },
  grow: { textMode: null, channels: [channel("scale", "multiply", "value", 0.6, 0.6, 1)] },
  shrink: { textMode: null, channels: [channel("scale", "multiply", "value", 1.4, 1.4, 1)] },
  blur: { textMode: null, channels: [channel("blur", "add", "value", 24, 24, 0), fadeOut] },
  "slide-left": { textMode: null, channels: [channel("offsetX", "add", "clip-width", 1, -1, 0)] },
  "slide-right": { textMode: null, channels: [channel("offsetX", "add", "clip-width", -1, 1, 0)] },
  "slide-up": { textMode: null, channels: [channel("offsetY", "add", "clip-height", 1, -1, 0)] },
  "slide-down": { textMode: null, channels: [channel("offsetY", "add", "clip-height", -1, 1, 0)] },
  spin: { textMode: null, channels: [channel("rotation", "add", "value", -360, 360, 0), fadeOut] },
  twist: { textMode: null, channels: [channel("rotation", "add", "value", -90, 90, 0), channel("scale", "multiply", "value", 0.3, 0.3, 1), fadeOut] },
  "appear-word": textPreset("word"), "appear-character": textPreset("character"), scramble: textPreset("scramble"),
};
/** Seconds between a group's children when an entry staggers them; null for an ordinary entry. */
export function staggerOf(entry) {
  const value = entry.params.stagger;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}
function segmentsOf(entry, spec, startTime, d) {
  const incoming = entry.direction === "in";
  return spec.channels.map((c) => ({ property: c.property, startTime, endTime: startTime + d, fromValue: incoming ? c.enter : c.neutral, toValue: incoming ? c.neutral : c.exit,
    unit: c.unit, easing: entry.easing, textMode: spec.textMode }));
}
/** A clip's own entries as segments of its time: an entry in rests at its end, an entry out at its start. */
export function clipSegments(entries, clipDuration) {
  const out = [];
  for (const entry of entries) {
    const spec = PRESETS[entry.preset], d = Math.min(Math.max(entry.duration, 0), clipDuration);
    if (staggerOf(entry) !== null || !spec || d <= 0) continue;
    out.push(...segmentsOf(entry, spec, entry.direction === "in" ? 0 : clipDuration - d, d));
  }
  return out;
}
/** A group's staggered entries for its child `index` of `count`, in the child's time. */
export function staggerSegments(entries, groupDuration, childStart, index, count) {
  const out = [];
  for (const entry of entries) {
    const stagger = staggerOf(entry), spec = PRESETS[entry.preset], d = Math.min(Math.max(entry.duration, 0), groupDuration);
    if (stagger === null || !spec || d <= 0) continue;
    out.push(...segmentsOf(entry, spec, entry.direction === "in" ? index * stagger - childStart : groupDuration - d - (count - 1 - index) * stagger - childStart, d));
  }
  return out;
}
const unit = (value, of, width, height) => (of === "clip-width" ? value * width : of === "clip-height" ? value * height : value);
export function segmentValueAt(seg, t, width, height) {
  const span = seg.endTime - seg.startTime, progress = span <= 1e-9 ? (t >= seg.endTime ? 1 : 0) : clamp01((t - seg.startTime) / span);
  const from = unit(seg.fromValue, seg.unit, width, height);
  return from + (unit(seg.toValue, seg.unit, width, height) - from) * applyEasing(seg.easing, progress);
}

// ---- a clip at a moment

const NEUTRAL_BEND = { amplitude: 0, wavelength: 1e3, phase: 0, stretch: 1 };
const BEND = { bendAmplitude: "amplitude", bendPhase: "phase", bendWavelength: "wavelength", bendStretch: "stretch" };
const PADDING = { paddingTop: 0, paddingRight: 1, paddingBottom: 2, paddingLeft: 3 };
const RADII = { radiusTL: "rTL", radiusTR: "rTR", radiusBR: "rBR", radiusBL: "rBL" };
const SET = { positionX: "x", positionY: "y", scaleX: "scaleX", scaleY: "scaleY", rotation: "rotation", skewX: "skewX", skewY: "skewY", opacity: "opacity", width: "width", height: "height",
  strokeWidth: "strokeWidth", blur: "blur", textProgress: "textProgress", maskX: "maskX", maskY: "maskY", morphProgress: "morphProgress", drawProgress: "drawProgress", number: "number" };

/** A counting text's number as it is written: rounded to its decimals, its thousands parted, between its prefix and suffix. */
export function countText(count, value) {
  const [whole, part] = Math.abs(value).toFixed(count.decimals).split(".");
  const parted = count.thousands ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, count.thousands) : whole;
  return `${count.prefix}${value < 0 && Number(`${whole}.${part ?? 0}`) !== 0 ? "-" : ""}${parted}${part ? `.${part}` : ""}${count.suffix}`;
}
const validStop = (i) => i !== null && i >= 0 && i < 16;

/** `segments`: the clip's preset segments (`clipSegments`, with a parent's `staggerSegments`). */
export function evalClip(clip, t, segments = []) {
  const tr = clip.transform;
  const ev = { x: tr.x, y: tr.y, scaleX: tr.scaleX, scaleY: tr.scaleY, rotation: tr.rotation, skewX: tr.skewX, skewY: tr.skewY, opacity: clip.opacity, width: clip.size.width, height: clip.size.height,
    strokeWidth: clip.kind === "rect" || clip.kind === "text" || clip.kind === "path" ? clip.stroke.width : 0, blur: 0, rTL: 0, rTR: 0, rBR: 0, rBL: 0, color: null, textProgress: 1,
    maskX: null, maskY: null, maskWidth: null, maskHeight: null, morphProgress: 0, revealProgress: 1,
    drawProgress: clip.kind === "path" ? clip.draw ?? 1 : 1, number: clip.kind === "text" && clip.count ? clip.count.value : null, textMode: null, stopOffsets: null, stopColors: null, stopOpacities: null, layout: null };
  if (clip.kind === "text" && clip.typography !== undefined) {
    const ty = clip.typography;
    ev.typography = ty === null ? null : { ...ty, drawProgress: clamp01(ty.drawProgress ?? 1), ...(ty.axes !== undefined ? { axes: { ...ty.axes } } : {}),
      ...(ty.features !== undefined ? { features: { ...ty.features } } : {}), ...(ty.bend ? { bend: { ...ty.bend } } : {}) };
  }
  if (clip.kind === "rect" || clip.kind === "media") {
    const cr = clip.cornerRadius;
    if (cr.mixed) [ev.rTL, ev.rTR, ev.rBR, ev.rBL] = [cr.tl, cr.tr, cr.br, cr.bl];
    else ev.rTL = ev.rTR = ev.rBR = ev.rBL = cr.uniform;
  }
  const stops = () => {
    ev.stopOffsets ??= Array(16).fill(null);
    ev.stopColors ??= Array(16).fill(null);
    ev.stopOpacities ??= Array(16).fill(null);
  };
  const layout = () => (ev.layout ??= { gap: null, rowGap: null, padding: [null, null, null, null] });
  for (const track of clip.animations) {
    const v = evalKeyframes(track.keyframes, t), p = track.property;
    if (v === null) continue;
    if (typeof v === "string") {
      if (p === "color") ev.color = v;
      else if (p === "gradientStopColor" && validStop(track.gradientStopIndex)) { stops(); ev.stopColors[track.gradientStopIndex] = v; }
      continue;
    }
    if (p in SET) ev[SET[p]] = v;
    else if (p === "offsetX") ev.x += v;
    else if (p === "offsetY") ev.y += v;
    else if (p === "scale") { ev.scaleX *= v; ev.scaleY *= v; }
    else if (p === "radius") ev.rTL = ev.rTR = ev.rBR = ev.rBL = v;
    else if (p in RADII) ev[RADII[p]] = v;
    else if (p === "revealProgress") ev.revealProgress = clamp01(v);
    else if (p === "fontWeight") { if (ev.typography) ev.typography.axes = { ...ev.typography.axes, wght: v }; }
    else if (p === "fontWidth") { if (ev.typography) ev.typography.axes = { ...ev.typography.axes, wdth: v }; }
    else if (p in BEND) { if (ev.typography) ev.typography.bend = { ...(ev.typography.bend ?? NEUTRAL_BEND), [BEND[p]]: v }; }
    else if (p === "textDrawProgress") { if (ev.typography) ev.typography.drawProgress = clamp01(v); }
    else if (p === "maskWidth") ev.maskWidth = Math.max(v, 0);
    else if (p === "maskHeight") ev.maskHeight = Math.max(v, 0);
    else if (p === "gap") layout().gap = Math.max(v, 0);
    else if (p === "rowGap") layout().rowGap = Math.max(v, 0);
    else if (p in PADDING) layout().padding[PADDING[p]] = Math.max(v, 0);
    else if (p === "gradientStopOffset" && validStop(track.gradientStopIndex)) { stops(); ev.stopOffsets[track.gradientStopIndex] = v; }
    else if (p === "gradientStopOpacity" && validStop(track.gradientStopIndex)) { stops(); ev.stopOpacities[track.gradientStopIndex] = v; }
  }
  // presets move what the keyframes left
  for (const seg of segments) {
    const v = segmentValueAt(seg, t, ev.width, ev.height);
    if (seg.property === "opacity") ev.opacity *= v;
    else if (seg.property === "scale") { ev.scaleX *= v; ev.scaleY *= v; }
    else if (seg.property === "offsetX") ev.x += v;
    else if (seg.property === "offsetY") ev.y += v;
    else if (seg.property === "rotation") ev.rotation += v;
    else if (seg.property === "blur") ev.blur += Math.max(v, 0);
    else if (seg.property === "textProgress") {
      ev.textProgress = Math.min(ev.textProgress, v);
      if (seg.textMode) ev.textMode = seg.textMode;
    }
  }
  return ev;
}

/** A clip's enabled effects with their animated parameters at `t`. */
export function evalEffects(clip, t) {
  const out = [];
  for (const ref of clip.effects) {
    if (!ref.enabled) continue;
    let params = null;
    for (const track of clip.animations) {
      if (track.property !== "effectParam" || track.effectId !== ref.id || !track.effectParam) continue;
      const v = evalKeyframes(track.keyframes, t);
      if (v === null) continue;
      params ??= { ...ref.params };
      params[track.effectParam] = v;
    }
    out.push({ kind: ref.kind, params: params ?? ref.params });
  }
  return out;
}

// ---- frames whose layout moves in time

const LAYOUT_TRACKS = new Set(["width", "height", "gap", "rowGap", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft"]), SIZE_TRACKS = new Set(["width", "height"]);
const laysOut = (clip) => clip.kind === "group" && clip.autoLayout != null;
const animates = (clip, property) => clip.animations.some((track) => track.property === property);

/** Whether a frame drawn at some moment can differ from the layout it was stored with. */
export function layoutAnimated(group) {
  if (group.animations.some((track) => LAYOUT_TRACKS.has(track.property))) return true;
  return group.children.some((child) => child.layoutAbsolute !== true && (child.animations.some((track) => SIZE_TRACKS.has(track.property)) || (laysOut(child) && layoutAnimated(child))));
}
function sizingAt(clip) {
  const sizing = clip.layoutSizing ?? { width: "fixed", height: clip.kind === "text" || laysOut(clip) ? "hug" : "fixed" };
  return { width: animates(clip, "width") ? "fixed" : sizing.width, height: animates(clip, "height") ? "fixed" : sizing.height };
}
/** The frame with what its layout reads set to its values at the frame's time `t`, and those tracks taken out,
 *  so that the layout works on plain numbers and the drawing does not apply them again. */
export function bakeLayout(group, t, segments) {
  const ev = evalClip(group, t, segments(group)), layout = group.autoLayout, channels = ev.layout;
  const autoLayout = !channels ? layout : { ...layout, gap: channels.gap ?? layout.gap, padding: { top: channels.padding[0] ?? layout.padding.top, right: channels.padding[1] ?? layout.padding.right,
    bottom: channels.padding[2] ?? layout.padding.bottom, left: channels.padding[3] ?? layout.padding.left }, ...(channels.rowGap !== null ? { rowGap: channels.rowGap } : {}) };
  return { ...group, size: { width: ev.width, height: ev.height }, layoutSizing: sizingAt(group), autoLayout, animations: group.animations.filter((track) => !LAYOUT_TRACKS.has(track.property)),
    children: group.children.map((child) => {
      if (child.layoutAbsolute === true) return child;
      const at = t - child.timeRange.start, childEv = evalClip(child, at, []);
      const sized = { ...child, size: { width: childEv.width, height: childEv.height }, layoutSizing: sizingAt(child), animations: child.animations.filter((track) => !SIZE_TRACKS.has(track.property)) };
      return laysOut(sized) ? bakeLayout(sized, at, segments) : sized;
    }) };
}
