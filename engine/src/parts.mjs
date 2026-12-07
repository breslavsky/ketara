// What any node may carry beside its own shape: animations, a shadow, effects, a blend mode, motion blur, a mask,
// and (a text) a staggered entrance of its letters, words or lines.
import { BLEND_MODES, onGroup, PROPERTIES } from "./properties.mjs";
import { bad, createId, number, optionalString } from "./params.mjs";
import { effectOf, parseAnimation, stackingRefusal, stacks, trackOf } from "./animate.mjs";
import { base, positive, topLeft } from "./clips.mjs";
import { LOOKS } from "./looks.mjs";

const missing = (raw, field) => raw[field] === undefined || raw[field] === null;
const plain = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
// Effects that run on a media file's own decoded frames: on an adjustment layer they would grade nothing.
const MEDIA_ONLY_EFFECTS = ["shader", "film-grain", "threshold-key", "lut"];

function checkFields(verb, where, value, allowed, what) {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) throw bad(verb, `${where}.${key}`, what, null);
}

/** The node's `animate` as tracks, each held to the node's own length and to what the node is. */
export function tracksOf(verb, node, where, duration, effects) {
  const raw = node.animate;
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw bad(verb, `${where}.animate`, "must be an array of animations", raw);
  const specs = raw.map((entry, i) => {
    const at = `${where}.animate[${i}]`;
    if (!plain(entry)) throw bad(verb, at, "must be an object", entry);
    const spec = parseAnimation(verb, entry, at, { seconds: duration, what: "the node it is on" }), { hint } = PROPERTIES[spec.property];
    if (hint === "shaped-text") {
      if (node.kind !== "text") throw bad(verb, `${at}.property`, "only applies to shaped text", spec.property);
      if (node.typography === undefined || node.typography === null) throw bad(verb, `${at}.property`, "needs the text node to declare typography", spec.property);
    }
    if (node.kind === "frame" && (!onGroup(spec.property) || hint === "mask" || hint === "box-mask")) throw bad(verb, `${at}.property`, "is not a frame animation; use size tracks for resize or reveal for clipping", spec.property);
    if (node.kind === "frame" && hint === "auto-layout" && node.layout === "none") throw bad(verb, `${at}.property`, "requires a frame layout", spec.property);
    if (hint === "frame" && !(node.kind === "frame" && node.reveal != null)) throw bad(verb, `${at}.property`, "needs a frame reveal", spec.property);
    if (hint === "path" && node.kind !== "path") throw bad(verb, `${at}.property`, "only applies to a path: its stroke is drawn from its start to this share of its length", spec.property);
    if (hint === "counting-text" && !(node.kind === "text" && node.count != null)) throw bad(verb, `${at}.property`, "needs a text with `count` — text(\"4,003\", { count: { thousands: \",\" }, animate: [{ property: \"number\", from: 0, to: 4003, duration: 1.4 }] })", spec.property);
    return spec;
  });
  const targets = specs.map((spec, i) => effectOf(verb, spec, effects, `${where}.animate[${i}]`));
  const seen = new Set();
  for (const spec of specs) {
    const target = spec.effectTarget, key = target ? `effect:${target.effectIndex}:${target.effectParam}` : spec.property;
    if (seen.has(key) && !stacks(spec.property)) throw bad(verb, `${where}.animate`, target ? `has two animations for effect ${target.effectIndex} param ${target.effectParam} — ${stackingRefusal(spec.property)}`
      : `has two ${spec.property} animations — ${stackingRefusal(spec.property)}`, spec.property);
    seen.add(key);
  }
  return specs.map((spec, i) => trackOf(spec, targets[i] ?? null));
}

function shadowOf(verb, node, where) {
  const raw = node.shadow;
  if (raw === undefined || raw === null) return [];
  if (!plain(raw)) throw bad(verb, `${where}.shadow`, "must be an object { x?, y?, blur?, color? }", raw);
  checkFields(verb, `${where}.shadow`, raw, ["x", "y", "blur", "color"], "is not a shadow field — a shadow takes x, y, blur, color");
  const num = (field, fallback) => (missing(raw, field) ? fallback : number(verb, raw, field, fallback));
  const blur = num("blur", 24);
  if (blur < 0) throw bad(verb, `${where}.shadow.blur`, "cannot be negative", blur);
  const color = missing(raw, "color") ? "rgba(0,0,0,0.35)" : raw.color;
  if (typeof color !== "string" || color.trim() === "") throw bad(verb, `${where}.shadow.color`, "must be a CSS colour string", color);
  return [{ id: createId(), kind: "drop-shadow", enabled: true, params: { offsetX: num("x", 0), offsetY: num("y", 12), blur, color } }];
}

export function effectsOf(verb, node, where) {
  const raw = node.effects;
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw bad(verb, `${where}.effects`, "must be an array of { kind, params? }", raw);
  return raw.map((entry, i) => {
    const at = `${where}.effects[${i}]`;
    if (!plain(entry)) throw bad(verb, at, "must be an object { kind, params? }", entry);
    checkFields(verb, at, entry, ["kind", "params"], "is not an effect field — an effect takes kind and params");
    if (typeof entry.kind !== "string" || entry.kind.trim() === "") throw bad(verb, `${at}.kind`, "must be a bare effect id such as \"blur\" or \"film-grain\"", entry.kind);
    const params = entry.params ?? {};
    if (typeof params !== "object" || Array.isArray(params)) throw bad(verb, `${at}.params`, "must be an object", params);
    const look = LOOKS[entry.kind];
    if (look) {      // a ready look takes its own few fields, and a slip in one is said, not drawn as the default
      for (const [key, value] of Object.entries(params)) {
        const spec = look.params.find((p) => p.id === key);
        if (!spec) throw bad(verb, `${at}.params.${key}`, `is not a field of the look "${entry.kind}" — it takes ${look.params.map((p) => p.id).join(", ")}`, null);
        if (spec.kind === "color" ? typeof value !== "string" || !/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value.trim()) : typeof value !== "number" || !Number.isFinite(value))
          throw bad(verb, `${at}.params.${key}`, spec.kind === "color" ? "must be a hex colour such as \"#ff732e\"" : `must be a number from ${spec.min} to ${spec.max}`, value);
      }
    }
    return { id: createId(), kind: entry.kind, enabled: true, params };
  });
}
/** A node's effects, in order, and its shadow after them. */
export const fxOf = (verb, node, where) => [...effectsOf(verb, node, where), ...shadowOf(verb, node, where)];

export function blendModeOf(verb, node, where) {
  const raw = node.blendMode;
  if (raw === undefined || raw === null) return null;
  if (!BLEND_MODES.includes(raw)) throw bad(verb, `${where}.blendMode`, `must be ${BLEND_MODES.join(", ")}`, raw);
  return raw;
}

export function motionBlurOf(verb, node, where) {
  const raw = node.motionBlur;
  if (raw === undefined || raw === null || raw === false) return null;
  const spec = raw === true ? {} : raw;
  if (typeof spec !== "object" || Array.isArray(spec)) throw bad(verb, `${where}.motionBlur`, "must be true or { samples?, shutter? }", raw);
  checkFields(verb, `${where}.motionBlur`, spec, ["samples", "shutter"], "is not a motion blur field — it takes samples and shutter");
  const samples = Math.round(number(verb, spec, "samples", 8));
  if (samples < 2 || samples > 16) throw bad(verb, `${where}.motionBlur.samples`, "must be 2..16 — one sample is no blur, and past 16 the trail stops changing", samples);
  const shutter = number(verb, spec, "shutter", 0.5);
  if (!(shutter > 0) || shutter > 1) throw bad(verb, `${where}.motionBlur.shutter`, "must be in (0, 1] — the fraction of the frame interval the shutter stays open", shutter);
  return { samples, shutter };
}

const SUPPORTED_PATH = /^[MLHVCQZmlhvcqz0-9\s,.eE+-]+$/;
function checkPath(verb, field, d) {
  if (d.trim() === "") throw bad(verb, field, "must be SVG path data, not empty", d);
  if (/[Aa]/.test(d)) throw bad(verb, field, "uses arcs (A), which cannot morph — export the shape as beziers", null);
  if (!SUPPORTED_PATH.test(d)) throw bad(verb, field, "holds characters outside M/L/H/V/C/Q/Z path data", null);
  if (!/[a-zA-Z]/.test(d)) throw bad(verb, field, "must start with a path command letter", null);
}

/** `mask`: what shows of the node. Written from its top left corner; the document keeps a box by its centre. */
export function maskOf(verb, node, where) {
  const raw = node.mask;
  if (raw === undefined || raw === null) return null;
  if (!plain(raw)) throw bad(verb, `${where}.mask`, "must be an object { x?, y?, width, height, shape?, radius?, feather?, invert? }", raw);
  checkFields(verb, `${where}.mask`, raw, ["x", "y", "width", "height", "shape", "radius", "feather", "invert", "d"], "is not a mask field — a mask takes x, y, width, height, shape, radius, feather, invert, d");
  const shape = raw.shape ?? (missing(raw, "d") ? "rectangle" : "path");
  if (shape !== "rectangle" && shape !== "ellipse" && shape !== "path") throw bad(verb, `${where}.mask.shape`, "must be \"rectangle\", \"ellipse\" or \"path\"", raw.shape);
  const feather = missing(raw, "feather") ? 0 : number(verb, raw, "feather", 0);
  if (feather < 0) throw bad(verb, `${where}.mask.feather`, "cannot be negative", feather);
  const x = missing(raw, "x") ? 0 : number(verb, raw, "x", 0), y = missing(raw, "y") ? 0 : number(verb, raw, "y", 0);
  const common = { enabled: true, shape, rotation: 0, feather, invert: raw.invert === true };
  if (shape === "path") {
    if (typeof raw.d !== "string" || raw.d.trim() === "") throw bad(verb, `${where}.mask.d`, "must be SVG path data when shape is \"path\"", raw.d);
    checkPath(verb, `${where}.mask.d`, raw.d);
    for (const key of ["width", "height", "radius"]) if (!missing(raw, key)) throw bad(verb, `${where}.mask.${key}`, "does not apply to a path mask — its shape and size are its \"d\"", raw[key]);
    return { ...common, x, y, width: 0, height: 0, cornerRadius: 0, d: raw.d };
  }
  if (!missing(raw, "d")) throw bad(verb, `${where}.mask.d`, "only applies when shape is \"path\"", raw.d);
  if (missing(raw, "width")) throw bad(verb, `${where}.mask.width`, "must be given for a rectangle or ellipse mask", null);
  if (missing(raw, "height")) throw bad(verb, `${where}.mask.height`, "must be given for a rectangle or ellipse mask", null);
  const width = positive(verb, raw, "width", 1), height = positive(verb, raw, "height", 1);
  return { ...common, x: x + width / 2, y: y + height / 2, width, height, cornerRadius: missing(raw, "radius") ? 0 : number(verb, raw, "radius", 0), d: null };
}

/** Path data with every number multiplied: a mask written in design pixels on a picture kept at its own size. */
export function scalePath(d, k) {
  if (k === 1) return d;
  return d.replace(/-?\d*\.?\d+(?:e[+-]?\d+)?/gi, (n) => { const scaled = Number(n) * k; return Number.isInteger(scaled) ? String(scaled) : scaled.toFixed(3); });
}

export function refusePathMaskResize(verb, node, where, mask) {
  if (!mask || mask.shape !== "path") return;
  for (const [i, raw] of (Array.isArray(node.animate) ? node.animate : []).entries())
    if (raw?.property === "maskWidth" || raw?.property === "maskHeight") throw bad(verb, `${where}.animate[${i}].property`, "cannot resize a path mask — its size is its \"d\"; animate maskX/maskY to slide it, or scale the clip", raw.property);
}

/** A text's `motion`: how each token starts, and the track of `textProgress` that carries them in. */
export function textMotionOf(verb, node, where, duration) {
  const raw = node.motion;
  if (raw === undefined || raw === null) return null;
  if (!plain(raw)) throw bad(verb, `${where}.motion`, "must be an object { by, from?, at?, duration?, overlap?, easing? }", raw);
  // A frame's motion (enter, exit) written on a text: the whole shape of a text's motion said at once, so a weak model
  // does not mend it one refused field after another (four builds in the harness's bench).
  if ("enter" in raw || "exit" in raw) throw bad(verb, `${where}.motion`, "is a frame's motion (enter, exit) on a text — a text's motion is how its tokens arrive: { by: \"word\", from: { y: 120 }, duration: 0.5, overlap: 0.6, easing: \"house\" } (by is character, word or line; easing linear, ease-out or house; overlap 0..0.95); for the whole text to come in as one, put it in a frame and give the frame motion.enter", Object.keys(raw).join(", "));
  checkFields(verb, `${where}.motion`, raw, ["by", "from", "at", "duration", "overlap", "easing"], "is not a motion field — motion takes by, from, at, duration, overlap, easing");
  const { by } = raw;
  if (by !== "character" && by !== "word" && by !== "line") throw bad(verb, `${where}.motion.by`, "must be \"character\", \"word\" or \"line\"", by);
  const from = missing(raw, "from") ? {} : raw.from;
  if (typeof from !== "object" || Array.isArray(from)) throw bad(verb, `${where}.motion.from`, "must be an object { opacity?, x?, y?, scale? }", from);
  checkFields(verb, `${where}.motion.from`, from, ["opacity", "x", "y", "scale"], "is not a from field — a token starts from opacity, x, y, scale");
  const easing = raw.easing ?? "ease-out";
  if (easing !== "linear" && easing !== "ease-out" && easing !== "house") throw bad(verb, `${where}.motion.easing`, `must be "linear", "ease-out" or "house"${plain(easing) ? " — an easing object (overshoot, spring, steps) is for a frame's enter or an animate track, not a text's tokens" : ""}`, raw.easing);
  const overlap = missing(raw, "overlap") ? 0.5 : number(verb, raw, "overlap", 0.5);
  if (overlap < 0 || overlap > 0.95) throw bad(verb, `${where}.motion.overlap`, "must be within 0..0.95 — at 1 every token would move as one", overlap);
  const at = missing(raw, "at") ? 0 : number(verb, raw, "at", 0);
  if (at < 0) throw bad(verb, `${where}.motion.at`, "is local to the node, so it cannot be negative", at);
  const fallback = Math.min(1, duration * 0.9), length = missing(raw, "duration") ? fallback : number(verb, raw, "duration", fallback);
  if (length <= 0) throw bad(verb, `${where}.motion.duration`, "must be positive seconds", length);
  if (at + length > duration + 1e-6) throw bad(verb, `${where}.motion.duration`, `must fit: the motion would end at ${at + length}s but the node it is on is only ${duration}s long`, length);
  const num = (field, otherwise) => (missing(from, field) ? otherwise : number(verb, from, field, otherwise));
  const key = (time, value) => ({ id: createId(), time, value, easing: { kind: "linear" } });
  return { motion: { by, from: { opacity: num("opacity", 0), x: num("x", 0), y: num("y", 0), scale: num("scale", 1) }, overlap, easing },
    track: { id: createId(), property: "textProgress", effectId: null, effectParam: null, gradientStopIndex: null, keyframes: [key(at, 0), key(at + length, 1)] } };
}

/** An adjustment layer: its effects grade what is drawn beneath it, in a box or over the whole frame. */
export function adjustmentClip(verb, scene, node, where, at, duration) {
  checkFields(verb, where, node, ["kind", "name", "at", "duration", "x", "y", "width", "height", "radius", "effects", "mask", "animate", "transition"],
    "is not an adjustment field — it takes x, y, width, height, radius, effects, mask, animate");
  const effects = effectsOf(verb, node, where);
  if (effects.length === 0) throw bad(verb, `${where}.effects`, "must name at least one effect — an adjustment with none grades nothing", null);
  for (const effect of effects) if (MEDIA_ONLY_EFFECTS.includes(effect.kind)) throw bad(verb, `${where}.effects`, `cannot carry "${effect.kind}" — it runs on decoded media frames, and on an adjustment layer it would silently grade nothing`, null);
  const boxed = !missing(node, "width");
  if (boxed !== !missing(node, "height")) throw bad(verb, where, "must declare both width and height, or neither — no box means the whole frame", null);
  if (!boxed) for (const key of ["x", "y", "radius"]) if (!missing(node, key)) throw bad(verb, `${where}.${key}`, "means nothing without a box — omit the box to grade the whole frame", node[key]);
  const width = boxed ? positive(verb, node, "width", 1) : 0, height = boxed ? positive(verb, node, "height", 1) : 0;
  const x = boxed ? number(verb, node, "x", 0) : 0, y = boxed ? number(verb, node, "y", 0) : 0;
  const radius = boxed && !missing(node, "radius") ? positive(verb, node, "radius", 1) : 0;
  const declared = maskOf(verb, node, where);
  refusePathMaskResize(verb, node, where, declared);
  if (declared && radius > 0) throw bad(verb, `${where}.radius`, "and a declared mask fight — one mask, one owner", radius);
  const mask = declared ?? (radius > 0 ? { enabled: true, shape: "rectangle", x: width / 2, y: height / 2, width, height, rotation: 0, cornerRadius: radius, feather: 0, invert: false, d: null } : null);
  return { ...base(optionalString(verb, node, "name") ?? "adjustment", { width, height }, topLeft(x, y), at, duration), kind: "adjustment", effects, mask,
    animations: tracksOf(verb, node, where, duration, effects) };
}
