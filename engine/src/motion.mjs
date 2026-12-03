// A frame's own choreography (`motion: { poses, cues, enter, settle, exit, timeline }`) compiled into keyframe
// tracks on the frame and on the child frames it names. A phase or a timeline step moves poses over a progress
// that goes from 0 to 1: a named curve, steps, an overshoot or a spring sampled into keys.
import { bad, createId } from "./params.mjs";
import { parseAnimation, trackOf } from "./animate.mjs";
import { groupClip } from "./clips.mjs";

const CHANNELS = { x: "offsetX", y: "offsetY", scale: "scale", scaleX: "scaleX", scaleY: "scaleY", opacity: "opacity", rotation: "rotation" };
const MAX_KEYS = 500, MAX_PLANS = 256, MAX_DEPTH = 8, SAMPLE_HZ = 120;
const SPRING_END_ERROR = 0.02, SPRING_END_SPEED = 0.1;    // a spring further from rest at its end has not settled
const LINEAR = { kind: "linear" }, TIMING = ["duration", "at", "easing"];

function object(verb, where, value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw bad(verb, where, "must be an object", value ?? null);
  return value;
}
function fields(verb, where, value, allowed) {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) throw bad(verb, `${where}.${key}`, `is not supported; expected ${allowed.join(", ")}`, null);
}
function finite(verb, where, value, fallback) {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value)) throw bad(verb, where, "must be a finite number", value ?? null);
  return value;
}
function nonnegative(verb, where, value, fallback) {
  const n = finite(verb, where, value, fallback);
  if (n < 0) throw bad(verb, where, "must be nonnegative", n);
  return n;
}
function positive(verb, where, value, fallback) {
  const n = finite(verb, where, value, fallback);
  if (n <= 0) throw bad(verb, where, "must be positive", n);
  return n;
}
function list(verb, where, value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_PLANS) throw bad(verb, where, `must be a non-empty array of at most ${MAX_PLANS} items`, null);
  return value;
}
const close = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= Number.EPSILON * 32 * Math.max(1, Math.abs(a), Math.abs(b));
const neutral = (property) => (property === "opacity" || property.startsWith("scale") ? 1 : 0);
function checkValue(verb, where, property, value) {
  if (!Number.isFinite(value) || (property === "opacity" && (value < 0 || value > 1)) || (property.startsWith("scale") && value < 0))
    throw bad(verb, where, `${property} would require clipping; opacity must stay in 0..1, scale must stay nonnegative, all values must stay finite`, value);
}

function pose(verb, where, value) {
  const raw = object(verb, where, value);
  fields(verb, where, raw, Object.keys(CHANNELS));
  if (Object.keys(raw).length === 0) throw bad(verb, where, "must name at least one pose property", null);
  const out = {};
  for (const [key, property] of Object.entries(CHANNELS)) {
    if (raw[key] === undefined) continue;
    const n = finite(verb, `${where}.${key}`, raw[key]);
    checkValue(verb, `${where}.${key}`, property, n);
    out[property] = n;
  }
  return out;
}
function poseOf(ctx, where, value) {
  if (value === undefined) return {};
  if (typeof value !== "string") return pose(ctx.verb, where, value);
  const found = ctx.poses.get(value);
  if (!found) throw bad(ctx.verb, where, `names missing pose "${value}"`, value);
  return found;
}

/** The lowest and highest a bezier's value goes: a curve that overshoots may carry a property out of its range. */
function extrema(verb, where, curve) {
  if (curve.kind !== "cubic-bezier") return [0, 1];
  const a = 3 * curve.y1 - 3 * curve.y2 + 1, b = 2 * (curve.y2 - 2 * curve.y1), c = curve.y1, disc = b * b - 4 * a * c;
  if (!Number.isFinite(disc)) throw bad(verb, where, "bezier handles overflow during interpolation", null);
  const roots = Math.abs(a) < 1e-12 ? (Math.abs(b) < 1e-12 ? [] : [-c / b]) : disc < 0 ? [] : [(-b + Math.sqrt(disc)) / (2 * a), (-b - Math.sqrt(disc)) / (2 * a)];
  return [0, 1, ...roots.filter((t) => t > 0 && t < 1).map((t) => 3 * (1 - t) ** 2 * t * curve.y1 + 3 * (1 - t) * t * t * curve.y2 + t ** 3)];
}

/** A damped spring's step response and its speed, in closed form for the three kinds of damping. */
function spring(verb, where, spec) {
  fields(verb, where, spec, ["kind", "stiffness", "damping", "mass"]);
  const stiffness = positive(verb, `${where}.stiffness`, spec.stiffness, 170), damping = positive(verb, `${where}.damping`, spec.damping, 26), mass = positive(verb, `${where}.mass`, spec.mass, 1);
  const omega = Math.sqrt(stiffness / mass), alpha = damping / (2 * mass), hz = Math.max(SAMPLE_HZ, omega * 16 / (2 * Math.PI));
  if (!Number.isFinite(hz) || !Number.isFinite(alpha)) throw bad(verb, where, "spring parameters overflow", null);
  if (close(alpha, omega)) return { hz, value: (t) => 1 - Math.exp(-omega * t) * (1 + omega * t), velocity: (t) => omega * omega * t * Math.exp(-omega * t) };
  if (alpha < omega) {
    const damped = Math.sqrt(omega * omega - alpha * alpha);
    return { hz, value: (t) => 1 - Math.exp(-alpha * t) * (Math.cos(damped * t) + alpha / damped * Math.sin(damped * t)),
      velocity: (t) => omega * omega / damped * Math.exp(-alpha * t) * Math.sin(damped * t) };
  }
  const root = Math.sqrt(alpha * alpha - omega * omega), slow = -omega * omega / (alpha + root), fast = -alpha - root;
  return { hz, value: (t) => 1 - (fast * Math.exp(slow * t) - slow * Math.exp(fast * t)) / (fast - slow),
    velocity: (t) => omega * omega * (Math.exp(fast * t) - Math.exp(slow * t)) / (fast - slow) };
}

/** A progress from 0 to 1 over `duration` as keys, with the values it passes through. A spring is scaled to land
 *  exactly on 1, and one that has not come to rest by the end is refused. */
function progress(verb, where, value, duration) {
  if (value === null) throw bad(verb, where, "must be an easing, not null", null);
  if (value === undefined || typeof value === "string" || Array.isArray(value)) {
    const keys = parseAnimation(verb, { property: "opacity", from: 0, to: 1, duration, easing: value ?? "ease-out" }, where, { seconds: duration, what: "motion" }).keyframes;
    return { keys, extrema: extrema(verb, where, keys[0].easing) };
  }
  const spec = object(verb, where, value);
  if (spec.kind === "steps") {
    fields(verb, where, spec, ["kind", "count"]);
    const count = positive(verb, `${where}.count`, spec.count);
    if (!Number.isSafeInteger(count)) throw bad(verb, `${where}.count`, "must be a positive safe integer", count);
    return { keys: [{ at: 0, value: 0, easing: { kind: "steps", count } }, { at: duration, value: 1, easing: LINEAR }], extrema: [0, 1] };
  }
  let evaluate, hz = SAMPLE_HZ;
  if (spec.kind === "overshoot") {
    fields(verb, where, spec, ["kind", "amount"]);
    const amount = nonnegative(verb, `${where}.amount`, spec.amount, 1.70158);
    evaluate = (u) => 1 + (amount + 1) * (u - 1) ** 3 + amount * (u - 1) ** 2;
  } else if (spec.kind === "spring") {
    const response = spring(verb, where, spec);
    hz = response.hz;
    const end = response.value(duration), endSpeed = Math.abs(response.velocity(duration) * duration / end);
    if (!Number.isFinite(end) || !Number.isFinite(endSpeed) || Math.abs(1 - end) > SPRING_END_ERROR || endSpeed > SPRING_END_SPEED)
      throw bad(verb, where, `spring has not settled: endpoint error ${Math.abs(1 - end)}, normalized endpoint velocity ${endSpeed}; increase duration or adjust damping`, null);
    evaluate = (u) => response.value(u * duration) / end;
  } else throw bad(verb, `${where}.kind`, "must be steps, overshoot or spring", spec.kind ?? null);
  const count = Math.max(2, Math.ceil(duration * hz));
  if (count + 1 > MAX_KEYS) throw bad(verb, where, `requires ${count + 1} sampled keys; limit is ${MAX_KEYS}, shorten duration or reduce spring stiffness`, null);
  const keys = Array.from({ length: count + 1 }, (_, i) => ({ at: duration * i / count, value: i === 0 ? 0 : i === count ? 1 : evaluate(i / count), easing: LINEAR }));
  return { keys, extrema: keys.map((k) => Number(k.value)) };
}

// ---- counters: a number that counts is a row of text states, one per frame of the scene

export function easingAt(curve, u) {
  if (curve.kind === "linear") return u;
  if (curve.kind === "hold") return 0;
  if (curve.kind === "steps") return Math.floor(u * curve.count) / curve.count;
  if (curve.kind === "bounce") {
    const d = 2.75;
    const shift = u < 1 / d ? 0 : u < 2 / d ? 1.5 / d : u < 2.5 / d ? 2.25 / d : 2.625 / d;
    const offset = u < 1 / d ? 0 : u < 2 / d ? 0.75 : u < 2.5 / d ? 0.9375 : 0.984375;
    return 7.5625 * (u - shift) ** 2 + offset;
  }
  const axis = (a, b, t) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 32; i++) { const mid = (lo + hi) / 2; if (axis(curve.x1, curve.x2, mid) < u) lo = mid; else hi = mid; }
  return axis(curve.y1, curve.y2, (lo + hi) / 2);
}
function progressAt(schedule, time) {
  const first = schedule.keys[0], last = schedule.keys.at(-1);
  if (time <= first.at) return Number(first.value);
  if (time >= last.at) return Number(last.value);
  let i = 0;
  while (schedule.keys[i + 1].at <= time) i++;
  const a = schedule.keys[i], b = schedule.keys[i + 1];
  return Number(a.value) + (Number(b.value) - Number(a.value)) * easingAt(a.easing, (time - a.at) / (b.at - a.at));
}
function counterProgress(verb, where, schedule, fps) {
  const duration = schedule.keys.at(-1).at, count = Math.ceil(duration * fps);
  if (!Number.isFinite(fps) || fps <= 0 || count + 1 > 256) throw bad(verb, where, "counter progress must fit 256 samples at scene fps; shorten duration", null);
  const keys = Array.from({ length: count + 1 }, (_, i) => { const at = i === count ? duration : i / fps; return { at, value: progressAt(schedule, at), easing: { kind: "hold" } }; });
  return { keys, extrema: keys.map((k) => k.value), sampleRate: fps };
}
function lowerCounter(verb, plan) {
  const { frame, template, spec } = plan;
  const formatted = (p) => {
    const value = p === 0 ? spec.from : p === 1 ? spec.to : spec.from + (spec.to - spec.from) * p;
    if (!Number.isFinite(value) || Math.abs(value) * 10 ** spec.decimals > Number.MAX_SAFE_INTEGER) throw bad(verb, plan.where, "counter exceeds the safe fixed-decimal range", value);
    return spec.prefix + Number(value.toFixed(spec.decimals)).toFixed(spec.decimals) + spec.suffix;
  };
  const states = [{ at: 0, text: formatted(Number(plan.progress.keys[0].value)) }];
  for (const [i, key] of plan.progress.keys.entries()) {
    const at = plan.times[i], text = formatted(Number(key.value));
    if (at >= frame.timeRange.duration || states.at(-1).text === text) continue;
    if (at === states.at(-1).at) states.pop();
    states.push({ at, text });
  }
  frame.children = states.map((state, i) => {
    const duration = (states[i + 1]?.at ?? frame.timeRange.duration) - state.at;
    return { ...groupClip(`${frame.name}: ${state.text}`, state.at, duration, frame.size), frame: { background: null, clip: false, radius: 0 },
      children: [{ ...template, id: createId(), text: state.text, timeRange: { start: 0, duration } }] };
  });
}

// ---- binding motion to frames

function startAt(ctx, where, value, base) {
  if (value === undefined || typeof value === "number") return base + nonnegative(ctx.verb, where, value, 0);
  const raw = object(ctx.verb, where, value);
  fields(ctx.verb, where, raw, ["cue", "offset"]);
  const cue = typeof raw.cue === "string" ? ctx.cues.get(raw.cue) : undefined;
  if (cue === undefined) throw bad(ctx.verb, `${where}.cue`, `names missing cue "${String(raw.cue)}"`, raw.cue ?? null);
  const at = cue + finite(ctx.verb, `${where}.offset`, raw.offset, 0);
  if (at < base && !close(at, base)) throw bad(ctx.verb, where, `cue at ${at}s precedes the sequence cursor ${base}s`, at);
  return at;
}
function target(ctx, where, value) {
  if (value === undefined) return ctx.frame;
  if (typeof value !== "string" || value.trim() === "") throw bad(ctx.verb, where, "must name an immediate child frame", value);
  const matches = ctx.frame.children.filter((c) => c.name === value);
  if (matches.length !== 1) throw bad(ctx.verb, where, matches.length > 1 ? `is ambiguous: ${matches.length} children named "${value}"` : `has no child named "${value}"`, value);
  const child = matches[0];
  if (child.kind !== "group" || !child.frame || ctx.authored[ctx.frame.children.indexOf(child)]?.kind !== "frame") throw bad(ctx.verb, where, "must target an authored frame; wrap other node kinds in a frame", value);
  return child;
}
/** A step's time in the life of the frame it moves: a child frame counts from its own start. */
function localWindow(ctx, frame, where, at, duration, schedule) {
  const origin = frame === ctx.frame ? 0 : frame.timeRange.start;
  let local = at - origin, end = at + duration - origin;
  if (close(local, 0)) local = 0;
  if (close(end, frame.timeRange.duration)) end = frame.timeRange.duration;
  if (!Number.isFinite(end) || local < 0 || end > frame.timeRange.duration || end <= local) throw bad(ctx.verb, where, `must fit frame "${frame.name}" local lifetime 0..${frame.timeRange.duration}s; resolved ${local}..${end}s`, null);
  if (ctx.segments.length + ctx.counters.length >= MAX_PLANS) throw bad(ctx.verb, where, `exceeds ${MAX_PLANS} motion bindings`, null);
  const n = schedule.keys.length;
  const times = schedule.keys.map((key, i) => (i === 0 ? local : i === n - 1 ? end : (schedule.sampleRate === undefined ? at + key.at : (at * schedule.sampleRate + i) / schedule.sampleRate) - origin));
  return { at: local, end, times };
}
function bind(ctx, spec, where, at, duration, schedule) {
  const frame = target(ctx, `${where}.target`, spec.target);
  const from = poseOf(ctx, `${where}.from`, spec.from), to = poseOf(ctx, `${where}.to`, spec.to);
  if (Object.keys(from).length + Object.keys(to).length === 0) throw bad(ctx.verb, where, "must declare from or to pose", null);
  ctx.segments.push({ frame, from, to, ...localWindow(ctx, frame, where, at, duration, schedule), progress: schedule, where });
}
function counterText(verb, where, value) {
  if (value === undefined) return "";
  if (typeof value !== "string" || value.length > 64 || /[\r\n]/.test(value)) throw bad(verb, where, "must be a single-line string of at most 64 characters", value);
  return value;
}
function bindCounter(ctx, binding, where, at, duration, schedule) {
  const { verb } = ctx;
  fields(verb, where, binding, ["target", "counter"]);
  if (binding.target === undefined) throw bad(verb, `${where}.target`, "must name the counter frame", null);
  const frame = target(ctx, `${where}.target`, binding.target);
  if (frame.autoLayout != null) throw bad(verb, where, "counter frame requires layout \"none\"", null);
  if (frame.layoutSizing?.width !== "fixed" || frame.layoutSizing.height !== "fixed") throw bad(verb, where, "counter frame requires fixed width and height", null);
  const template = frame.children[0];
  if (frame.children.length !== 1 || template?.kind !== "text") throw bad(verb, where, "counter frame must contain exactly one static text template", null);
  if (template.motion || template.animations.length || template.presetAnimations.length || template.matte || /[\r\n]/.test(template.text)) throw bad(verb, where, "counter text must be static, single-line, without motion, animations or matte", null);
  if (template.timeRange.start !== 0 || !close(template.timeRange.duration, frame.timeRange.duration)) throw bad(verb, where, "counter text must cover the frame's full lifetime", null);
  if (ctx.counters.some((c) => c.frame === frame)) throw bad(verb, where, `counter content conflicts with another counter on frame "${frame.name}"`, null);
  const raw = object(verb, `${where}.counter`, binding.counter);
  fields(verb, `${where}.counter`, raw, ["from", "to", "decimals", "prefix", "suffix"]);
  const decimals = nonnegative(verb, `${where}.counter.decimals`, raw.decimals, 0);
  if (!Number.isInteger(decimals) || decimals > 6) throw bad(verb, `${where}.counter.decimals`, "must be an integer in 0..6", decimals);
  const spec = { from: finite(verb, `${where}.counter.from`, raw.from), to: finite(verb, `${where}.counter.to`, raw.to), decimals,
    prefix: counterText(verb, `${where}.counter.prefix`, raw.prefix), suffix: counterText(verb, `${where}.counter.suffix`, raw.suffix) };
  ctx.counters.push({ frame, template, spec, times: localWindow(ctx, frame, where, at, duration, schedule).times, progress: schedule, where });
}

function leaf(ctx, spec, where, at) {
  const duration = positive(ctx.verb, `${where}.duration`, spec.duration);
  let schedule = progress(ctx.verb, `${where}.easing`, spec.easing, duration);
  if (spec.targets === undefined) bind(ctx, spec, where, at, duration, schedule);
  else {
    fields(ctx.verb, where, spec, [...TIMING, "targets"]);
    const bindings = list(ctx.verb, `${where}.targets`, spec.targets).map((value, i) => object(ctx.verb, `${where}.targets[${i}]`, value));
    if (bindings.some((b) => b.counter !== undefined)) schedule = counterProgress(ctx.verb, where, schedule, ctx.fps);
    for (const [i, binding] of bindings.entries()) {
      const path = `${where}.targets[${i}]`;
      if (binding.counter !== undefined) bindCounter(ctx, binding, path, at, duration, schedule);
      else { fields(ctx.verb, path, binding, ["target", "from", "to"]); bind(ctx, binding, path, at, duration, schedule); }
    }
  }
  return at + duration;
}

function timeline(ctx, value, where, base, depth) {
  if (depth > MAX_DEPTH || ++ctx.plans > MAX_PLANS) throw bad(ctx.verb, where, `exceeds motion limits (${MAX_DEPTH} levels, ${MAX_PLANS} plans)`, null);
  const spec = object(ctx.verb, where, value);
  const modes = ["sequence", "parallel", "stagger"].filter((key) => spec[key] !== undefined);
  if (modes.length > 1) throw bad(ctx.verb, where, "must use exactly one of sequence, parallel or stagger", null);
  const at = startAt(ctx, `${where}.at`, spec.at, base);
  if (modes.length === 0) {
    fields(ctx.verb, where, spec, [...TIMING, "target", "from", "to", "targets"]);
    return leaf(ctx, spec, where, at);
  }
  const mode = modes[0];
  fields(ctx.verb, where, spec, [mode, "at", ...(mode === "sequence" ? ["gap"] : mode === "stagger" ? ["each"] : [])]);
  const gap = mode === "sequence" ? nonnegative(ctx.verb, `${where}.gap`, spec.gap, 0) : 0;
  const each = mode === "stagger" ? nonnegative(ctx.verb, `${where}.each`, spec.each) : 0;
  let end = at;
  for (const [i, child] of list(ctx.verb, `${where}.${mode}`, spec[mode]).entries())
    end = Math.max(end, timeline(ctx, child, `${where}.${mode}[${i}]`, mode === "sequence" ? end + (i === 0 ? 0 : gap) : at + i * each, depth + 1));
  return end;
}

const conflicts = (a, b) => a === b || [a, b].sort().join() === "offsetX,positionX" || [a, b].sort().join() === "offsetY,positionY"
  || (a === "scale" && (b === "scaleX" || b === "scaleY")) || (b === "scale" && (a === "scaleX" || a === "scaleY"));

/** The steps of every frame and property joined into one track each: a step with no `from` goes on from where the
 *  one before it came to rest, and a jump between two steps is refused. */
function tracks(ctx) {
  const byFrame = new Map();
  for (const segment of ctx.segments) {
    if (!byFrame.has(segment.frame)) byFrame.set(segment.frame, new Map());
    const channels = byFrame.get(segment.frame);
    for (const property of Object.keys({ ...segment.from, ...segment.to })) {
      const raw = segment.frame.animations.find((t) => conflicts(property, t.property));
      if (raw) throw bad(ctx.verb, segment.where, `${property} motion conflicts with existing animate or child motion ${raw.property} on frame "${segment.frame.name}"; use one owner per property`, null);
      const alias = [...channels.keys()].find((p) => p !== property && conflicts(p, property));
      if (alias) throw bad(ctx.verb, segment.where, `${property} motion conflicts with ${alias}; use uniform scale or axis scales, not both`, null);
      if (!channels.has(property)) channels.set(property, []);
      channels.get(property).push(segment);
    }
  }
  for (const [frame, channels] of byFrame) for (const [property, segments] of channels) {
    segments.sort((a, b) => a.at - b.at);
    const keys = [];
    let previous;
    for (const segment of segments) {
      const last = keys.at(-1);
      if (previous && segment.at < previous.end && !close(segment.at, previous.end)) throw bad(ctx.verb, segment.where, `${property} overlaps ${previous.where} on frame "${frame.name}"`, null);
      const from = segment.from[property] ?? (last ? Number(last.value) : neutral(property)), to = segment.to[property] ?? neutral(property);
      if (last && !close(Number(last.value), from)) throw bad(ctx.verb, segment.where, `${property} has a discontinuity from ${String(last.value)} to ${from}; omit from to continue the settled pose`, null);
      for (const p of segment.progress.extrema) checkValue(ctx.verb, segment.where, property, from + (to - from) * p);
      if (last) { if (close(segment.at, last.at)) keys.pop(); else keys[keys.length - 1] = { ...last, easing: { kind: "hold" } }; }
      const n = segment.progress.keys.length;
      for (const [i, key] of segment.progress.keys.entries()) keys.push({ at: segment.times[i], value: i === 0 ? from : i === n - 1 ? to : from + (to - from) * Number(key.value), easing: key.easing });
      if (keys.length > MAX_KEYS) throw bad(ctx.verb, segment.where, `${property} exceeds ${MAX_KEYS} compiled keyframes`, null);
      previous = segment;
    }
    frame.animations.push(trackOf({ property, keyframes: keys }));
  }
}

/** `frame`: the compiled group; `authored`: the nodes its children were written as; `fps`: the scene's. */
export function compileFrameMotion(verb, value, where, frame, authored, fps) {
  if (value === undefined) return;
  const spec = object(verb, where, value);
  fields(verb, where, spec, ["poses", "cues", "enter", "settle", "exit", "timeline"]);
  const poses = new Map(), cues = new Map();
  if (spec.poses !== undefined) for (const [name, raw] of Object.entries(object(verb, `${where}.poses`, spec.poses))) {
    if (!name.trim()) throw bad(verb, `${where}.poses`, "pose names must not be empty", name);
    poses.set(name, pose(verb, `${where}.poses.${name}`, raw));
  }
  if (spec.cues !== undefined) for (const [name, raw] of Object.entries(object(verb, `${where}.cues`, spec.cues))) {
    const at = nonnegative(verb, `${where}.cues.${name}`, raw);
    if (!name.trim() || at > frame.timeRange.duration) throw bad(verb, `${where}.cues.${name}`, "must name a time inside the frame lifetime", raw);
    cues.set(name, at);
  }
  const ctx = { verb, frame, authored, poses, cues, segments: [], counters: [], fps, plans: 0 };
  let cursor = 0;
  for (const phase of ["enter", "settle", "exit"]) {
    if (spec[phase] === undefined) continue;
    const path = `${where}.${phase}`, entry = object(verb, path, spec[phase]);
    fields(verb, path, entry, [...TIMING, "anchor", "from", "to"]);
    const anchor = entry.anchor === undefined ? (phase === "exit" ? "end" : "start") : entry.anchor;
    if (anchor !== "start" && anchor !== "end") throw bad(verb, `${path}.anchor`, "must be start or end", anchor);
    const duration = positive(verb, `${path}.duration`, entry.duration);
    cursor = leaf(ctx, entry, path, anchor === "end" ? frame.timeRange.duration - duration - nonnegative(verb, `${path}.at`, entry.at, 0) : startAt(ctx, `${path}.at`, entry.at, phase === "settle" ? cursor : 0));
  }
  if (spec.timeline !== undefined) timeline(ctx, spec.timeline, `${where}.timeline`, 0, 0);
  if (ctx.segments.length + ctx.counters.length === 0) throw bad(verb, where, "must declare enter, settle, exit or timeline motion", null);
  tracks(ctx);
  for (const counter of ctx.counters) lowerCounter(verb, counter);
}
