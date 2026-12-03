// A tree of nodes (`p.compose(nodes, { at, dur, name, camera })`) compiled into one clip of the document: every
// node becomes a clip, a group or a sequence holds its children in its own time, siblings may be each other's
// stencils, and a camera moves nodes that stand at a depth.
import { bad, createId, finite, index as trackIndexOf, number, optionalString, positiveSeconds, seconds } from "./params.mjs";
import { clipEnd, groupClip, place, positive, rectClip, rectParams, textClip, textParams, TIME_EPSILON, topLeft } from "./clips.mjs";
import { mediaClip, mediaParams, mediaScale, pathClip, pathParams } from "./shapes.mjs";
import { adjustmentClip, blendModeOf, fxOf, maskOf, motionBlurOf, refusePathMaskResize, scalePath, textMotionOf, tracksOf } from "./parts.mjs";
import { compileFrame } from "./frame.mjs";

const MAX_DEPTH = 8;
const KINDS = ["text", "rect", "path", "media", "adjustment", "group", "sequence", "frame"];
const PRESETS = ["fade", "blur", "grow", "shrink", "slide-left", "slide-right", "slide-up", "slide-down", "spin", "twist"];
const CAMERA_CURVES = { linear: null, house: [0.16, 1, 0.3, 1], "ease-out": [0.215, 0.61, 0.355, 1], "ease-in": [0.55, 0.055, 0.675, 0.19], "ease-in-out": [0.645, 0.045, 0.355, 1] };
const CAMERA_SAMPLES = 6;     // keys a camera move is written out in, per stretch between two of its keyframes
const missing = (raw, field) => raw[field] === undefined || raw[field] === null;
const plain = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

function nodesOf(verb, raw, field) {
  const value = raw[field];
  if (!Array.isArray(value) || value.length === 0) throw bad(verb, field, "must be a non-empty array of nodes", value ?? null);
  return value.map((entry, i) => { if (!plain(entry)) throw bad(verb, `${field}[${i}]`, "must be a node object", entry); return entry; });
}
const rebased = (children, start) => children.map((clip) => ({ ...clip, timeRange: { ...clip.timeRange, start: clip.timeRange.start - start } }));

/** What a clip of any kind gets from its node beside its shape. */
function dressed(verb, node, where, clip, duration, mask = maskOf(verb, node, where)) {
  refusePathMaskResize(verb, node, where, mask);
  const blur = motionBlurOf(verb, node, where), blend = blendModeOf(verb, node, where), effects = fxOf(verb, node, where);
  const out = { ...clip, effects, animations: tracksOf(verb, node, where, duration, effects) };
  if (mask) out.mask = mask;
  if (blur) out.motionBlur = blur;
  if (blend) out.blendMode = blend;
  return out;
}

/** A group's own box: none (the scene's), or `x, y, width, height` its children are placed inside. */
function groupBox(verb, node, where, scene) {
  const declared = ["x", "y", "width", "height"].filter((k) => !missing(node, k));
  if (declared.length === 0) {
    if (!missing(node, "origin")) throw bad(verb, `${where}.origin`, "needs a box: give the group x, y, width and height", node.origin);
    return { size: { width: scene.width, height: scene.height }, transform: topLeft(0, 0) };
  }
  if (!declared.includes("width") || !declared.includes("height")) throw bad(verb, `${where}.${declared[0]}`, "a group with geometry needs width AND height — children go group-local, so the box must be real", null);
  const width = positive(verb, node, "width", 1), height = positive(verb, node, "height", 1), x = number(verb, node, "x", 0), y = number(verb, node, "y", 0);
  const origin = node.origin ?? "top-left";
  if (origin !== "top-left" && origin !== "center") throw bad(verb, `${where}.origin`, "must be \"top-left\" or \"center\"", node.origin);
  return { size: { width, height }, transform: origin === "center" ? { ...topLeft(x + width / 2, y + height / 2), anchorX: 0.5, anchorY: 0.5 } : topLeft(x, y) };
}

/** A sequence's children one after another: each says how long it is, none says when. */
function sequenceSpans(verb, nodes, where, at, gap) {
  let cursor = at;
  return nodes.map((node, i) => {
    if (missing(node, "duration")) throw bad(verb, `${where}.children[${i}].duration`, "must be stated, because a sequence places each child after the one before it", null);
    const duration = positiveSeconds(verb, node, "duration"), start = missing(node, "at") ? cursor : seconds(verb, node, "at");
    cursor = start + duration + gap;
    return { at: start, duration };
  });
}

/** A cut between two children of a sequence: the one leaves and the next comes over half the transition each. */
function applyTransitions(verb, nodes, children, where) {
  const ease = { kind: "cubic-bezier", x1: 0.215, y1: 0.61, x2: 0.355, y2: 1 };
  for (const [i, raw] of nodes.entries()) {
    const spec = raw.transition, at = `${where}.children[${i}].transition`;
    if (spec === undefined || spec === null) continue;
    if (!plain(spec)) throw bad(verb, at, "must be an object { preset?, duration }", spec);
    for (const key of Object.keys(spec)) if (!["preset", "duration"].includes(key)) throw bad(verb, `${at}.${key}`, "is not a transition field — a transition takes preset and duration", null);
    const preset = spec.preset ?? "fade";
    if (!PRESETS.includes(preset)) throw bad(verb, `${at}.preset`, `must be one of ${PRESETS.join(", ")}`, spec.preset);
    const out = children[i], into = children[i + 1];
    if (!into || !out) throw bad(verb, at, "sits on the last child — a transition is a cut INTO the next one, so there must be one", null);
    const half = positiveSeconds(verb, spec, "duration") / 2;
    if (half > out.timeRange.duration + 1e-6 || half > into.timeRange.duration + 1e-6) throw bad(verb, `${at}.duration`, `is longer than the shots around the cut (${out.timeRange.duration}s → ${into.timeRange.duration}s) — each side must hold duration/2`, half * 2);
    const entry = (direction) => ({ id: createId(), preset, direction, duration: half, easing: ease, params: {} });
    out.presetAnimations = [...out.presetAnimations, entry("out")];
    into.presetAnimations = [...into.presetAnimations, entry("in")];
  }
}

/** A node's name goes onto its clip, and `matte: "name"` makes a sibling of that name its stencil. */
function applyMattes(verb, nodes, clips, where) {
  for (const [i, node] of nodes.entries()) if (clips[i] && typeof node.name === "string" && node.name.trim() !== "") clips[i] = { ...clips[i], name: node.name };
  for (const [i, node] of nodes.entries()) {
    const raw = node.matte, at = `${where}[${i}].matte`;
    if (raw === undefined || raw === null) continue;
    const spec = typeof raw === "string" ? { source: raw } : raw;
    if (typeof spec !== "object" || Array.isArray(spec)) throw bad(verb, at, "must be a sibling name or { source, invert? }", raw);
    for (const key of Object.keys(spec)) if (!["source", "invert"].includes(key)) throw bad(verb, `${at}.${key}`, "is not a matte field — a matte takes source and invert", null);
    const { source } = spec;
    if (typeof source !== "string" || source.trim() === "") throw bad(verb, `${at}.source`, "must name a sibling node", source);
    const found = nodes.map((n, j) => j).filter((j) => nodes[j].name === source);
    if (found.length === 0) throw bad(verb, `${at}.source`, `names no sibling — the stencil must be a SIBLING node named "${source}"`, source);
    if (found.length > 1) throw bad(verb, `${at}.source`, `is ambiguous — ${found.length} siblings are named "${source}"`, source);
    if (found[0] === i) throw bad(verb, `${at}.source`, "is the node itself — a clip cannot be its own stencil", source);
    if (clips[found[0]] && clips[i]) clips[i] = { ...clips[i], matte: { source: clips[found[0]].id, mode: "alpha", invert: spec.invert === true } };
  }
}

function compileNode(verb, scene, assets, node, where, span, depth) {
  if (depth > MAX_DEPTH) throw bad(verb, where, `nests deeper than ${MAX_DEPTH} levels`, null);
  const kind = optionalString(verb, node, "kind") ?? "";
  if (!KINDS.includes(kind)) throw bad(verb, `${where}.kind`, `must be one of ${KINDS.join(", ")}`, kind || null);
  const at = missing(node, "at") ? span.at : seconds(verb, node, "at"), duration = missing(node, "duration") ? span.duration : positiveSeconds(verb, node, "duration");
  if (at < span.at - 1e-6 || at + duration > span.at + span.duration + 1e-6) throw bad(verb, where, `runs ${at}s..${at + duration}s, outside the ${span.at}s..${span.at + span.duration}s it is composed into, so it would never be seen`, null);
  const timed = { ...node, at, duration };
  if (kind === "frame") {
    const effects = fxOf(verb, node, where);
    const frame = compileFrame(verb, scene, node, where, { at, duration }, {
      child: (child, childScene, childSpan, childWhere) => compileNode(verb, childScene, assets, child, childWhere, childSpan, depth + 1),
      tracks: (raw, length) => tracksOf(verb, raw, where, length, effects),
      mattes: (nodes, children, childWhere) => applyMattes(verb, nodes, children, childWhere),
    });
    const blur = motionBlurOf(verb, node, where), blend = blendModeOf(verb, node, where), out = { ...frame, effects };
    if (blur) out.motionBlur = blur;
    if (blend) out.blendMode = blend;
    return out;
  }
  if (kind !== "text" && !missing(node, "motion")) throw bad(verb, `${where}.motion`, "is a text thing — tokens are what stagger", null);
  if (kind === "text") {
    const clip = textClip(scene, textParams(verb, timed, assets)), mask = maskOf(verb, node, where);
    refusePathMaskResize(verb, node, where, mask);
    const motion = textMotionOf(verb, node, where, duration), effects = fxOf(verb, node, where), tracks = tracksOf(verb, node, where, duration, effects);
    if (motion && tracks.some((t) => t.property === "textProgress")) throw bad(verb, `${where}.motion`, "drives textProgress itself — animate one or the other, not both", null);
    const blur = motionBlurOf(verb, node, where), blend = blendModeOf(verb, node, where), out = { ...clip, effects, animations: motion ? [...tracks, motion.track] : tracks };
    if (mask) out.mask = mask;
    if (motion) out.motion = motion.motion;
    if (blur) out.motionBlur = blur;
    if (blend) out.blendMode = blend;
    return out;
  }
  if (kind === "rect") return dressed(verb, node, where, rectClip(rectParams(verb, timed)), duration);
  if (kind === "path") return dressed(verb, node, where, pathClip(pathParams(verb, where, timed), at, duration), duration);
  if (kind === "media") {
    const spec = mediaParams(verb, where, timed), asset = assets.find((a) => a.id === spec.assetId);
    if (!asset) throw new Error(`${verb}: "assetId" "${spec.assetId}" is not in this document's asset list (import it first; known: ${assets.length === 0 ? "none" : assets.map((a) => a.id).join(", ")})`);
    const clip = mediaClip(verb, where, spec, asset), raw = maskOf(verb, node, where), k = mediaScale(verb, where, spec, asset);
    // The picture keeps its own pixels and is scaled by its transform, so a mask written in design pixels is divided by that scale.
    const mask = raw ? { ...raw, d: raw.d === null ? null : scalePath(raw.d, 1 / k), x: raw.x / k, y: raw.y / k, width: raw.width / k, height: raw.height / k,
      cornerRadius: raw.cornerRadius / k, feather: raw.feather / k } : null;
    refusePathMaskResize(verb, node, where, raw);
    return dressed(verb, node, where, clip, duration, mask);
  }
  if (kind === "adjustment") return adjustmentClip(verb, scene, node, where, at, duration);
  // a group or a sequence
  const childNodes = nodesOf(verb, node, "children");
  let spans;
  if (kind === "sequence") {
    spans = sequenceSpans(verb, childNodes, where, at, missing(node, "gap") ? 0 : seconds(verb, node, "gap"));
    const last = spans[spans.length - 1], runsTo = last ? last.at + last.duration : at;
    if (runsTo > at + duration + 1e-6) throw bad(verb, where, `holds ${runsTo - at}s of children but is ${duration}s long, so the last of them would never be seen`, null);
  } else {
    spans = childNodes.map(() => ({ at, duration }));
    const stray = childNodes.findIndex((c) => !missing(c, "transition"));
    if (stray >= 0) throw bad(verb, `${where}.children[${stray}].transition`, "only means something in a <sequence>, where children cut into each other", null);
  }
  const children = childNodes.map((child, i) => compileNode(verb, scene, assets, child, `${where}.children[${i}]`, spans[i] ?? { at, duration }, depth + 1));
  if (kind === "sequence") applyTransitions(verb, childNodes, children, where);
  applyMattes(verb, childNodes, children, `${where}.children`);
  const start = Math.min(...children.map((c) => c.timeRange.start)), end = Math.max(...children.map(clipEnd)), box = groupBox(verb, node, where, scene);
  const group = { ...groupClip(optionalString(verb, node, "name") ?? (kind === "sequence" ? "Sequence" : "Group"), start, Math.max(end - start, TIME_EPSILON), box.size),
    transform: box.transform, children: rebased(children, start) };
  return dressed(verb, node, where, group, group.timeRange.duration);
}

// ---- the camera of a compose call

function bezierAt(x1, y1, x2, y2, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const axis = (p1, p2, t) => 3 * (1 - t) * (1 - t) * t * p1 + 3 * (1 - t) * t * t * p2 + t * t * t;
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (axis(x1, x2, mid) < x) lo = mid; else hi = mid; }
  return axis(y1, y2, (lo + hi) / 2);
}
function cameraOf(verb, raw) {
  const spec = raw.camera;
  if (spec === undefined || spec === null) return null;
  if (!plain(spec)) throw bad(verb, "camera", "must be { focal?, keyframes: [{ at, x?, y?, dolly?, easing? }] }", spec);
  for (const key of Object.keys(spec)) if (!["focal", "keyframes"].includes(key)) throw bad(verb, `camera.${key}`, "is not a camera field — a camera takes focal and keyframes", null);
  const focal = number(verb, spec, "focal", 1000);
  if (!(focal > 0)) throw bad(verb, "camera.focal", "must be a positive distance in scene pixels", focal);
  if (!Array.isArray(spec.keyframes) || spec.keyframes.length < 2) throw bad(verb, "camera.keyframes", "must hold at least two keyframes — a camera that never moves is a transform, not a camera", spec.keyframes);
  const keys = spec.keyframes.map((k, i) => {
    if (!plain(k)) throw bad(verb, `camera.keyframes[${i}]`, "must be { at, x?, y?, dolly?, easing? }", k);
    for (const key of Object.keys(k)) if (!["at", "x", "y", "dolly", "easing"].includes(key)) throw bad(verb, `camera.keyframes[${i}].${key}`, "is not a camera keyframe field — it takes at, x, y, dolly, easing", null);
    const name = k.easing ?? "ease-out";
    if (typeof name !== "string" || !Object.hasOwn(CAMERA_CURVES, name)) throw bad(verb, `camera.keyframes[${i}].easing`, `must be one of ${Object.keys(CAMERA_CURVES).join(", ")}`, k.easing);
    const b = CAMERA_CURVES[name];
    return { at: seconds(verb, k, "at"), x: number(verb, k, "x", 0), y: number(verb, k, "y", 0), dolly: number(verb, k, "dolly", 0), easing: b ? (u) => bezierAt(...b, u) : (u) => u };
  });
  for (let i = 1; i < keys.length; i++) if (keys[i].at <= keys[i - 1].at) throw bad(verb, `camera.keyframes[${i}].at`, "must be strictly after the previous keyframe", keys[i].at);
  return { focal, keys };
}
function cameraAt(keys, t) {
  if (t <= keys[0].at) return keys[0];
  if (t >= keys.at(-1).at) return keys.at(-1);
  const i = keys.findIndex((k) => t <= k.at), a = keys[i - 1], b = keys[i], u = b.easing((t - a.at) / (b.at - a.at));
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, dolly: a.dolly + (b.dolly - a.dolly) * u };
}

/** A node with a `z` is wrapped in a group that the camera moves: farther layers slide less, and grow as the
 *  camera comes to them. The move is written out as keys, so the document holds no camera. */
function applyCamera(verb, scene, nodes, clips, raw) {
  const cam = cameraOf(verb, raw), deep = nodes.map((n, i) => i).filter((i) => !missing(nodes[i], "z"));
  if (!cam) {
    if (deep.length > 0) throw bad(verb, `nodes[${deep[0]}].z`, "does nothing without a camera — add camera: { keyframes } to the compose call", nodes[deep[0]].z);
    return;
  }
  if (deep.length === 0) throw bad(verb, "camera", "has nothing at depth — give at least one node a z (0 moves 1:1 with the camera, larger is farther)", null);
  const times = [];
  for (let i = 1; i < cam.keys.length; i++) {
    const a = cam.keys[i - 1].at, b = cam.keys[i].at;
    for (let s = i === 1 ? 0 : 1; s <= CAMERA_SAMPLES; s++) times.push(a + (b - a) * s / CAMERA_SAMPLES);
  }
  for (const i of deep) {
    const z = finite(verb, nodes[i], "z"), clip = clips[i];
    if (z <= -cam.focal) throw bad(verb, `nodes[${i}].z`, `is behind the camera — z must be greater than -focal (${-cam.focal})`, z);
    if (!clip) continue;
    const start = clip.timeRange.start, pan = cam.focal / (cam.focal + z);
    const grow = (c) => {
      const left = cam.focal + z - c.dolly;
      if (left <= 0) throw bad(verb, "camera.keyframes", `dolly reaches the layer at z ${z} — the camera would pass through it`, c.dolly);
      return (cam.focal + z) / left;
    };
    const chain = (property, value) => ({ id: createId(), property, effectId: null, effectParam: null, gradientStopIndex: null,
      keyframes: times.map((t) => ({ id: createId(), time: Math.max(0, t - start), value: value(cameraAt(cam.keys, t)), easing: { kind: "linear" } })) });
    clips[i] = { ...groupClip(`${clip.name} @z ${z}`, start, clip.timeRange.duration, { width: scene.width, height: scene.height }),
      transform: { ...topLeft(scene.width / 2, scene.height / 2), anchorX: 0.5, anchorY: 0.5 }, children: rebased([clip], start),
      animations: [chain("offsetX", (c) => -c.x * pan * grow(c)), chain("offsetY", (c) => -c.y * pan * grow(c)), chain("scale", grow)] };
  }
}

/** One compose call into the document: `raw` is `{ at, duration, name, nodes, camera?, trackIndex? }`. Every node's
 *  refusal is told at once, so one pass of the agent mends one build. Returns the index of the track it landed on. */
export function compose(doc, raw) {
  const verb = "compose", scene = doc.scenes.find((s) => s.id === doc.activeSceneId) ?? doc.scenes[0];
  if (!scene) throw new Error("compose: the document has no scene");
  const at = seconds(verb, raw, "at"), duration = positiveSeconds(verb, raw, "duration"), nodes = nodesOf(verb, raw, "nodes"), compiled = [], problems = [];
  for (const [i, node] of nodes.entries()) {
    try { compiled.push(compileNode(verb, scene, doc.assets, node, `nodes[${i}]`, { at, duration }, 0)); } catch (error) { problems.push(error instanceof Error ? error.message : String(error)); }
  }
  if (problems.length > 0) throw new Error(problems.length === 1 ? problems[0] : `${verb}: ${problems.length} problems — all of them, so one pass fixes one build:\n- ${problems.join("\n- ")}`);
  applyMattes(verb, nodes, compiled, "nodes");
  applyCamera(verb, scene, nodes, compiled, raw);
  const clip = compiled.length === 1 ? { ...compiled[0], name: optionalString(verb, raw, "name") ?? optionalString(verb, nodes[0] ?? {}, "name") ?? compiled[0].name }
    : { ...groupClip(optionalString(verb, raw, "name") ?? "Overlay", at, duration, { width: scene.width, height: scene.height }), children: rebased(compiled, at), id: createId() };
  return place(verb, scene, missing(raw, "trackIndex") ? null : trackIndexOf(verb, raw, "trackIndex"), clip);
}
