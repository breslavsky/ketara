// One animation of one property, as a film writes it (`{ property, from, to, at, duration, easing }` or a chain
// `{ property, keyframes: [{ at, value, easing? }], repeat? }`), checked against the span it must fit and turned
// into a track of the document. Times are local to the node the animation rides on.
import { ANIMATABLE, PROPERTIES } from "./properties.mjs";
import { bad, createId, positiveSeconds, requireString, seconds } from "./params.mjs";

const bezier = (x1, y1, x2, y2) => ({ kind: "cubic-bezier", x1, y1, x2, y2 });
// `house` does most of the easing of every film: a fast start that settles long.
export const CURVES = new Map([
  ["linear", { kind: "linear" }], ["house", bezier(0.16, 1, 0.3, 1)], ["ease-out", bezier(0.215, 0.61, 0.355, 1)],
  ["ease-in", bezier(0.55, 0.055, 0.675, 0.19)], ["ease-in-out", bezier(0.645, 0.045, 0.355, 1)], ["smooth", bezier(0.4, 0, 0.6, 1)],
  ["hold", { kind: "hold" }], ["bounce", { kind: "bounce" }],
]);
const NAMES = [...CURVES.keys()];
const MAX_KEYFRAMES = 500;   // more is a generator's bug, not an animation
const STACKABLE = new Set(["offsetX", "offsetY", "scale"]);   // offsets add and scale multiplies across tracks
const ADDITIVE = { positionX: "offsetX", positionY: "offsetY", scaleX: "scale", scaleY: "scale" };

/** A curve by its name, or four bezier handles as a design tool exports them. */
export function curveFrom(verb, field, raw, fallback) {
  if (raw === undefined || raw === null) return fallback;
  if (Array.isArray(raw)) {
    if (raw.length !== 4 || raw.some((n) => typeof n !== "number" || !Number.isFinite(n))) throw bad(verb, field, "as an array must be four finite numbers [x1, y1, x2, y2]", raw);
    const [x1, y1, x2, y2] = raw;
    if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) throw bad(verb, field, "bezier x handles must be within 0..1 — time cannot flow backwards", raw);
    return bezier(x1, y1, x2, y2);
  }
  if (typeof raw === "string") {
    const curve = CURVES.get(raw);
    if (!curve) throw bad(verb, field, `must be one of ${NAMES.join(", ")}, or [x1, y1, x2, y2]`, raw);
    return curve;
  }
  throw bad(verb, field, `is a NAME or four handle numbers, not an object: one of ${NAMES.join(", ")}, or [x1, y1, x2, y2]. The raw object form is what silently resets to linear when a field is wrong`, null);
}
const defaultCurve = (verb, params) => curveFrom(verb, "easing", params.easing, CURVES.get("ease-out"));

function valueOf(verb, field, raw) {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "") return raw.trim();
  throw bad(verb, field, "must be a number, or a CSS colour for a colour channel", null);
}
function checkKind(verb, field, property, value) {
  const { kinds, label } = PROPERTIES[property];
  if (kinds.includes(typeof value === "number" ? "scalar" : "color")) return;
  throw bad(verb, field, `for ${label} must be ${kinds[0] === "scalar" ? "a finite number" : "a CSS colour string"}`, value);
}

function effectTarget(verb, params, where, property) {
  const hasIndex = params.effectIndex !== undefined, hasParam = params.effectParam !== undefined;
  if (property !== "effectParam") {
    if (hasIndex) throw bad(verb, `${where}.effectIndex`, "only applies when property is \"effectParam\"", params.effectIndex);
    if (hasParam) throw bad(verb, `${where}.effectParam`, "only applies when property is \"effectParam\"", params.effectParam);
    return null;
  }
  if (!hasIndex && !hasParam) return null;
  const { effectIndex, effectParam } = params;
  if (typeof effectIndex !== "number" || !Number.isInteger(effectIndex) || effectIndex < 0) throw bad(verb, `${where}.effectIndex`, "must be an integer >= 0 selecting the node's declared effect", effectIndex);
  if (typeof effectParam !== "string" || effectParam.trim() === "") throw bad(verb, `${where}.effectParam`, "must be a non-empty numeric parameter key", effectParam);
  return { effectIndex, effectParam: effectParam.trim() };
}

/** `repeat: n` is the chain written out n times: no loop lives in the document, so a frame stays a function of t. */
function unrolled(verb, params, where, frames) {
  const times = params.repeat;
  if (times === undefined || times === null) return frames;
  if (typeof times !== "number" || !Number.isInteger(times) || times < 2) throw bad(verb, `${where}.repeat`, "must be a whole number of times, at least 2", times);
  const first = frames[0], last = frames[frames.length - 1];
  if (last.value !== first.value) throw bad(verb, `${where}.repeat`, `needs a chain that ends where it starts (${String(first.value)}), not at ${String(last.value)} — otherwise every cycle boundary jumps`, times);
  const cycle = last.at - first.at, out = [...frames];
  for (let c = 1; c < times; c++) for (const frame of frames.slice(1)) out.push({ ...frame, at: frame.at + cycle * c });
  return out;
}

function chain(verb, params, where, fits, property, target) {
  const raw = params.keyframes;
  if (!Array.isArray(raw) || raw.length < 2) throw bad(verb, `${where}.keyframes`, "must be an array of at least two { at, value } keyframes", raw);
  const fallback = defaultCurve(verb, params);
  const frames = raw.map((entry, i) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) throw bad(verb, `${where}.keyframes[${i}]`, "must be an object { at, value, easing? }", entry);
    if (typeof entry.at !== "number" || !Number.isFinite(entry.at) || entry.at < 0) throw bad(verb, `${where}.keyframes[${i}].at`, "must be a non-negative number of seconds, local to what it moves", entry.at);
    return { at: entry.at, value: valueOf(verb, `${where}.keyframes[${i}].value`, entry.value), easing: curveFrom(verb, `${where}.keyframes[${i}].easing`, entry.easing, fallback) };
  });
  for (let i = 1; i < frames.length; i++) {
    const here = frames[i], before = frames[i - 1];
    if (here.at <= before.at) throw bad(verb, `${where}.keyframes[${i}].at`, `must come after the keyframe before it (${before.at}s) — a chain flows one way`, here.at);
    if (typeof here.value !== typeof before.value) throw bad(verb, `${where}.keyframes[${i}].value`, `must be the same kind of value as the rest (a ${typeof before.value})`, here.value);
  }
  frames.forEach((frame, i) => checkKind(verb, `${where}.keyframes[${i}].value`, property, frame.value));
  const all = unrolled(verb, params, where, frames), last = all[all.length - 1];
  if (last.at > fits.seconds + 1e-6) throw bad(verb, `${where}.keyframes`, `must fit: the chain ends at ${last.at}s but ${fits.what} is only ${fits.seconds}s long, so those keyframes would never play`, last.at);
  if (all.length > MAX_KEYFRAMES) throw bad(verb, `${where}.keyframes`, `unrolls to ${all.length} keyframes; more than ${MAX_KEYFRAMES} is a generator bug`, all.length);
  return { property, keyframes: all, effectTarget: target };
}

/** `value: (t) => number`: a motion written as a function of the seconds since it began (a wheel that keeps turning,
 *  a wave), read every `every` seconds (a thirtieth by default) and kept as keyframes joined straight, so the
 *  document holds no code and a frame stays a function of t. A long one is read less often, never past the limit. */
function sampled(verb, params, where, fits, property, target) {
  for (const key of ["from", "to", "keyframes", "repeat", "easing"]) if (params[key] !== undefined) throw bad(verb, `${where}.${key}`, "does not go with `value: (t) => ...`: the function is the whole motion", null);
  const at = seconds(verb, params, "at", 0), duration = positiveSeconds(verb, params, "duration"), end = at + duration;
  if (end > fits.seconds + 1e-6) throw bad(verb, `${where}.duration`, `must fit: the animation would end at ${end}s but ${fits.what} is only ${fits.seconds}s long`, duration);
  const asked = params.every ?? 1 / 30;
  if (typeof asked !== "number" || !(asked > 0)) throw bad(verb, `${where}.every`, "must be a positive number of seconds between readings", asked);
  const count = Math.max(1, Math.min(MAX_KEYFRAMES - 1, Math.ceil(duration / asked - 1e-9))), keyframes = [];
  for (let i = 0; i <= count; i++) {
    const t = (duration * i) / count, value = params.value(t);
    if (typeof value !== "number" || !Number.isFinite(value)) throw bad(verb, `${where}.value`, `must give a finite number at every moment; at ${t.toFixed(3)}s it gave`, value);
    checkKind(verb, `${where}.value`, property, value);
    keyframes.push({ at: at + t, value: Math.round(value * 1e4) / 1e4, easing: { kind: "linear" } });
  }
  return { property, keyframes, effectTarget: target };
}

/** One animation parsed and checked. `fits`: `{ seconds, what }`, the span it must end within. */
export function parseAnimation(verb, params, where, fits) {
  const property = requireString(verb, params, "property");
  if (!ANIMATABLE.includes(property)) throw bad(verb, "property", `must be animatable: ${ANIMATABLE.join(", ")}. A track on anything else is dropped by normalization and the clip simply never moves`, property);
  const target = effectTarget(verb, params, where, property);
  if (typeof params.value === "function") return sampled(verb, params, where, fits, property, target);
  if (params.keyframes !== undefined) {
    if (params.from !== undefined || params.to !== undefined) throw bad(verb, `${where}.keyframes`, "and from/to are two ways to say one thing — use one of them", null);
    return chain(verb, params, where, fits, property, target);
  }
  if (params.repeat !== undefined) throw bad(verb, `${where}.repeat`, "belongs to the keyframes form — a from/to pair has nothing to cycle back to", params.repeat);
  const from = valueOf(verb, "from", params.from), to = valueOf(verb, "to", params.to);
  const at = seconds(verb, params, "at", 0), duration = positiveSeconds(verb, params, "duration"), easing = defaultCurve(verb, params);
  if (typeof from !== typeof to) throw bad(verb, `${where}.to`, `must be the same kind of value as from (a ${typeof from})`, to);
  checkKind(verb, `${where}.from`, property, from);
  checkKind(verb, `${where}.to`, property, to);
  const end = at + duration;
  if (end > fits.seconds + 1e-6) throw bad(verb, `${where}.duration`, `must fit: the animation would end at ${end}s but ${fits.what} is only ${fits.seconds}s long, so those keyframes would never play`, duration);
  return { property, keyframes: [{ at, value: from, easing }, { at: end, value: to, easing: { kind: "linear" } }], effectTarget: target };
}

export const stacks = (property) => STACKABLE.has(property);
/** Why a second track on a property is refused, with the way out when there is one. */
export function stackingRefusal(property) {
  const instead = ADDITIVE[property];
  return `two tracks on one property fight${instead ? `; ${instead} tracks stack, so animate ${instead} instead` : "; only offsetX, offsetY and scale stack"}`;
}

/** The effect an `effectParam` animation names, among the effects the node declared. */
export function effectOf(verb, spec, effects, where) {
  if (spec.property !== "effectParam") return null;
  if (!spec.effectTarget) throw bad(verb, `${where}.effectIndex`, "and effectParam are required when property is \"effectParam\"", null);
  const effect = effects[spec.effectTarget.effectIndex];
  if (!effect) throw bad(verb, `${where}.effectIndex`, `is out of range — the node has ${effects.length} declared effect${effects.length === 1 ? "" : "s"}`, spec.effectTarget.effectIndex);
  const base = effect.params[spec.effectTarget.effectParam];
  if (typeof base !== "number" || !Number.isFinite(base)) throw bad(verb, `${where}.effectParam`, `must name a finite numeric param on declared effect ${spec.effectTarget.effectIndex}`, spec.effectTarget.effectParam);
  if (spec.keyframes.some((k) => typeof k.value !== "number")) throw bad(verb, `${where}.keyframes`, "must use finite numeric values for a numeric effect parameter", null);
  return effect;
}

/** A checked animation as a track of the document. The last keyframe's curve describes no segment. */
export function trackOf(spec, effect = null) {
  const last = spec.keyframes.length - 1;
  return { id: createId(), property: spec.property, effectId: effect?.id ?? null, effectParam: spec.effectTarget?.effectParam ?? null, gradientStopIndex: null,
    keyframes: spec.keyframes.map((k, i) => ({ id: createId(), time: k.at, value: k.value, easing: i === last ? { kind: "linear" } : k.easing })) };
}
