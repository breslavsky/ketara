// The document: what a project is on disk and what `project.read()` hands back. `normalized` brings whatever was
// built into the one form every reader relies on: every field present, every default filled in, nothing extra.
import { ANIMATABLE, BLEND_MODES } from "./properties.mjs";
import { createId } from "./params.mjs";

const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const rec = (v) => (isRecord(v) ? v : {}), arr = (v) => (Array.isArray(v) ? v : []);
const str = (v, fallback) => (typeof v === "string" ? v : fallback);
const num = (v, fallback) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const bool = (v, fallback) => (typeof v === "boolean" ? v : fallback);
const idOf = (v) => (typeof v === "string" && v.length > 0 ? v : createId());
const json = (v) => (isRecord(v) ? structuredClone(v) : {});
const clipEnd = (clip) => clip.timeRange.start + clip.timeRange.duration;

export function emptyDocument(name, { width = 1920, height = 1080, fps = 30 } = {}) {
  const scene = { id: createId(), name: "New Scene", x: 0, y: 0, width, height, background: { type: "solid", color: "#000000" }, fps, duration: 0, tracks: [], markers: [] };
  const now = Date.now();
  return { id: createId(), name, schemaVersion: 2, scenes: [scene], activeSceneId: scene.id, assets: [], createdAt: now, modifiedAt: now };
}

function easing(value) {
  const r = rec(value);
  if (r.kind === "cubic-bezier") return { kind: "cubic-bezier", x1: num(r.x1, 0), y1: num(r.y1, 0), x2: num(r.x2, 1), y2: num(r.y2, 1) };
  if (r.kind === "steps") return { kind: "steps", count: Math.max(1, Math.round(num(r.count, 4))) };
  return { kind: r.kind === "hold" || r.kind === "bounce" ? r.kind : "linear" };
}
function fill(value, fallback) {
  const r = rec(value);
  if (r.type === "gradient") return { type: "gradient", gradientKind: r.gradientKind === "radial" ? "radial" : "linear", angle: num(r.angle, 0),
    stops: arr(r.stops).map((s) => ({ offset: num(rec(s).offset, 0), color: str(rec(s).color, "#ffffff"), opacity: num(rec(s).opacity, 1) })) };
  if (r.type === "media") return { type: "media", assetId: str(r.assetId, ""), fit: r.fit === "contain" || r.fit === "fill" ? r.fit : "cover" };
  return { type: "solid", color: str(r.color, fallback) };
}
const effect = (v) => ({ id: idOf(rec(v).id), kind: str(rec(v).kind, "unknown"), enabled: bool(rec(v).enabled, true), params: json(rec(v).params) });
const keyframe = (v) => { const r = rec(v); return { id: idOf(r.id), time: num(r.time, 0), value: typeof r.value === "string" || typeof r.value === "number" ? r.value : 0, easing: easing(r.easing) }; };
function track(v) {
  const r = rec(v);
  return { id: idOf(r.id), property: ANIMATABLE.includes(r.property) ? r.property : "opacity", effectId: typeof r.effectId === "string" ? r.effectId : null,
    effectParam: typeof r.effectParam === "string" ? r.effectParam : null, gradientStopIndex: typeof r.gradientStopIndex === "number" ? r.gradientStopIndex : null,
    keyframes: arr(r.keyframes).map(keyframe).sort((a, b) => a.time - b.time) };
}
const preset = (v) => { const r = rec(v); return { id: idOf(r.id), preset: str(r.preset, "fade"), direction: r.direction === "out" ? "out" : "in", duration: num(r.duration, 0.5), easing: easing(r.easing), params: json(r.params) }; };
function mask(v) {
  if (!isRecord(v)) return null;
  return { enabled: bool(v.enabled, true), shape: v.shape === "ellipse" || v.shape === "path" ? v.shape : "rectangle", x: num(v.x, 0), y: num(v.y, 0), width: num(v.width, 0), height: num(v.height, 0),
    rotation: num(v.rotation, 0), cornerRadius: num(v.cornerRadius, 0), feather: num(v.feather, 0), invert: bool(v.invert, false), d: typeof v.d === "string" && v.d.trim() !== "" ? v.d : null };
}
function transform(v) {
  const r = rec(v);
  return { x: num(r.x, 0), y: num(r.y, 0), scaleX: num(r.scaleX, 1), scaleY: num(r.scaleY, 1), rotation: num(r.rotation, 0), skewX: num(r.skewX, 0), skewY: num(r.skewY, 0),
    anchorX: num(r.anchorX, 0.5), anchorY: num(r.anchorY, 0.5), flipX: bool(r.flipX, false), flipY: bool(r.flipY, false) };
}
const corners = (v) => { const r = rec(v); return { mixed: bool(r.mixed, false), uniform: num(r.uniform, 0), tl: num(r.tl, 0), tr: num(r.tr, 0), br: num(r.br, 0), bl: num(r.bl, 0) }; };
const stroke = (v) => ({ color: str(rec(v).color, "#000000"), width: num(rec(v).width, 0) });
function transitionRef(v) {
  if (!isRecord(v) || str(v.kind, "") === "") return null;
  return { id: idOf(v.id), kind: v.kind, params: json(v.params) };
}
function motionBlur(v) {
  if (!isRecord(v)) return null;
  const samples = Math.round(num(v.samples, 0)), shutter = num(v.shutter, 0);
  return samples < 2 || shutter <= 0 ? null : { samples: Math.min(samples, 16), shutter: Math.min(shutter, 1) };
}
function matte(v) {
  if (!isRecord(v) || typeof v.source !== "string" || v.source === "" || (v.mode !== undefined && v.mode !== "alpha")) return null;
  return { source: v.source, mode: "alpha", invert: v.invert === true };
}
function textMotion(v) {
  if (!isRecord(v)) return null;
  const from = isRecord(v.from) ? v.from : {};
  return { by: v.by === "character" || v.by === "line" ? v.by : "word", from: { opacity: num(from.opacity, 0), x: num(from.x, 0), y: num(from.y, 0), scale: num(from.scale, 1) },
    overlap: Math.min(Math.max(num(v.overlap, 0.5), 0), 0.95), easing: v.easing === "linear" || v.easing === "house" ? v.easing : "ease-out" };
}
function typography(v) {
  if (v === null) return null;
  const out = { fontAssetId: v.fontAssetId };
  for (const key of ["axes", "features"]) if (v[key] !== undefined) out[key] = { ...v[key] };
  for (const key of ["script", "language", "direction"]) if (v[key] !== undefined) out[key] = v[key];
  if (Array.isArray(v.fallback) && v.fallback.length) out.fallback = v.fallback.filter((id) => typeof id === "string");
  if (v.bend !== undefined) out.bend = v.bend === null ? null : { ...v.bend };
  if (v.drawProgress !== undefined) out.drawProgress = Math.min(Math.max(v.drawProgress, 0), 1);
  return out;
}
function frameOf(v) {
  if (v === null) return null;
  const out = { background: v.background === null ? null : fill(v.background, "#000000"), clip: v.clip, radius: v.radius };
  if (v.reveal !== undefined) out.reveal = v.reveal;
  return out;
}
function autoLayout(v) {
  if (v === null) return null;
  const out = { direction: v.direction, gap: v.gap, padding: { top: v.padding.top, right: v.padding.right, bottom: v.padding.bottom, left: v.padding.left }, align: v.align, justify: v.justify };
  for (const key of ["initialization", "order", "wrap"]) if (v[key] !== undefined) out[key] = v[key];
  for (const key of ["columns", "rowGap"]) if (v[key] !== undefined && v[key] !== null) out[key] = v[key];
  return out;
}

function clipBase(r, name) {
  const out = { id: idOf(r.id), name: str(r.name, name), transform: transform(r.transform), size: { width: num(rec(r.size).width, 0), height: num(rec(r.size).height, 0) },
    opacity: num(r.opacity, 1), blendMode: BLEND_MODES.includes(r.blendMode) ? r.blendMode : "normal", effects: arr(r.effects).map(effect),
    timeRange: { start: num(rec(r.timeRange).start, 0), duration: Math.max(num(rec(r.timeRange).duration, 0), 0) }, animations: arr(r.animations).map(track),
    presetAnimations: arr(r.presetAnimations).map(preset), mask: mask(r.mask), transitionIn: transitionRef(r.transitionIn), locked: bool(r.locked, false), hidden: bool(r.hidden, false) };
  const blur = motionBlur(r.motionBlur), stencil = matte(r.matte);
  if (blur) out.motionBlur = blur;
  if (stencil) out.matte = stencil;
  if (r.layoutSizing !== undefined) out.layoutSizing = r.layoutSizing === null ? null : { width: r.layoutSizing.width, height: r.layoutSizing.height };
  if (r.layoutAbsolute === true) out.layoutAbsolute = true;
  return out;
}
/** A file that plays: its trim, and a clip never longer than what the trim leaves at its speed. */
function playing(r, base, durations) {
  const assetId = str(r.assetId, ""), fallbackEnd = durations.get(assetId) ?? base.timeRange.duration;
  const trim = { start: num(rec(r.trim).start, 0), end: num(rec(r.trim).end, fallbackEnd) }, speed = num(r.speed, 1) > 0 ? num(r.speed, 1) : 1;
  const longest = (trim.end - trim.start) / speed;
  const timeRange = trim.end > trim.start && base.timeRange.duration > longest ? { ...base.timeRange, duration: longest } : base.timeRange;
  return { assetId, trim, volume: num(r.volume, 1), muted: bool(r.muted, false), speed, preservePitch: bool(r.preservePitch, true), timeRange };
}
function clip(value, durations) {
  const r = rec(value), kind = str(r.kind, "rect");
  if (kind === "text") {
    const out = { ...clipBase(r, "Text"), kind, text: str(r.text, ""), fontFamily: str(r.fontFamily, "Inter"), fontSize: num(r.fontSize, 48), fontWeight: num(r.fontWeight, 400),
      italic: bool(r.italic, false), letterSpacing: num(r.letterSpacing, 0), lineHeight: num(r.lineHeight, 1.2), align: ["left", "center", "right"].includes(r.align) ? r.align : "left",
      fill: fill(r.fill, "#d9d9d9"), stroke: stroke(r.stroke), motion: textMotion(r.motion) };
    if (r.typography !== undefined) out.typography = typography(r.typography);
    if (isRecord(r.count)) out.count = { value: typeof r.count.value === "number" ? r.count.value : null, decimals: Math.min(Math.max(Math.round(num(r.count.decimals, 0)), 0), 6),
      thousands: str(r.count.thousands, ""), prefix: str(r.count.prefix, ""), suffix: str(r.count.suffix, "") };
    return out;
  }
  if (kind === "path") return { ...clipBase(r, "Path"), kind, d: str(r.d, ""), morphTo: typeof r.morphTo === "string" && r.morphTo.trim() !== "" ? r.morphTo : null,
    fill: r.fill === null || r.fill === undefined ? null : fill(r.fill, "#d9d9d9"), stroke: stroke(r.stroke), cap: r.cap === "round" ? "round" : "butt",
    dash: Array.isArray(r.dash) ? r.dash.filter((n) => typeof n === "number" && n >= 0) : [],
    ...(typeof r.draw === "number" ? { draw: Math.min(Math.max(r.draw, 0), 1) } : {}) };
  if (kind === "media") {
    const base = clipBase(r, "Media"), out = { ...base, kind, ...playing(r, base, durations), cornerRadius: corners(r.cornerRadius) };
    if (r.layoutFit !== undefined) out.layoutFit = r.layoutFit;
    return out;
  }
  if (kind === "audio") { const base = clipBase(r, "Audio"); return { ...base, kind, ...playing(r, base, durations) }; }
  if (kind === "adjustment") return { ...clipBase(r, "Adjustment"), kind };
  if (kind === "group") {
    const out = { ...clipBase(r, "Group"), kind, children: arr(r.children).map((child) => clip(child, durations)) };
    if (r.frame !== undefined) out.frame = frameOf(r.frame);
    if (r.autoLayout !== undefined) out.autoLayout = autoLayout(r.autoLayout);
    return out;
  }
  return { ...clipBase(r, "Rectangle"), kind: "rect", fill: fill(r.fill, "#d9d9d9"), stroke: stroke(r.stroke), cornerRadius: corners(r.cornerRadius) };
}

function asset(value) {
  const r = rec(value), kind = ["video", "audio", "font", "component"].includes(r.kind) ? r.kind : "image";
  const number = (v) => (typeof v === "number" ? v : null);
  return { id: idOf(r.id), name: str(r.name, "Asset"), kind, mimeType: str(r.mimeType, ""), byteSize: num(r.byteSize, 0), duration: number(r.duration), width: number(r.width),
    height: number(r.height), uri: str(r.uri, ""), hash: typeof r.hash === "string" ? r.hash : null };
}

export function normalized(raw) {
  const assets = arr(raw.assets).map(asset), durations = new Map(assets.map((a) => [a.id, a.duration]));
  const scenes = raw.scenes.map((value) => {
    const r = rec(value);
    const tracks = arr(r.tracks).map((t) => ({ id: idOf(t.id), name: str(t.name, "Track"), mode: t.mode === "sequential" ? "sequential" : "default", clips: arr(t.clips).map((c) => clip(c, durations)),
      locked: bool(t.locked, false), hidden: bool(t.hidden, false), muted: bool(t.muted, false), solo: bool(t.solo, false), volume: num(t.volume, 1) }));
    return { id: idOf(r.id), name: str(r.name, "Scene"), x: num(r.x, 0), y: num(r.y, 0), width: num(r.width, 1920), height: num(r.height, 1080), background: fill(r.background, "#000000"),
      fps: num(r.fps, 30), duration: Math.max(0, ...tracks.flatMap((t) => t.clips.map(clipEnd))), tracks, markers: [] };
  });
  const now = Date.now();
  return { id: idOf(raw.id), name: str(raw.name, "Untitled project"), schemaVersion: 2, scenes, activeSceneId: scenes.some((s) => s.id === raw.activeSceneId) ? raw.activeSceneId : scenes[0].id,
    assets, createdAt: num(raw.createdAt, now), modifiedAt: num(raw.modifiedAt, now) };
}
