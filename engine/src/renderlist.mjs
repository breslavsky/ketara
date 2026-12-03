// What a frame is made of: the clips alive at a moment as items to paint, each with its matrix, its size, its
// opacity, its fill, its mask and its effects at that moment, groups holding their children. Pictures and videos
// are named as slots (`asset`, `time`) for the caller to fill with pixels. Nothing here draws.
import { bakeLayout, clipSegments, countText, evalClip, evalEffects, layoutAnimated, staggerOf, staggerSegments } from "./evaluate.mjs";

const DEG = Math.PI / 180, IDENTITY = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Translate(x, y) · Rotate · Skew · Scale (with flips) · Translate(-anchor). */
export function composeMatrix(ev, base) {
  const r = ev.rotation * DEG, cos = Math.cos(r), sin = Math.sin(r), kx = Math.tan(ev.skewX * DEG), ky = Math.tan(ev.skewY * DEG);
  const sx = base.flipX ? -ev.scaleX : ev.scaleX, sy = base.flipY ? -ev.scaleY : ev.scaleY;
  const a = (cos - sin * ky) * sx, b = (sin + cos * ky) * sx, c = (cos * kx - sin) * sy, d = (sin * kx + cos) * sy;
  const ox = -base.anchorX * ev.width, oy = -base.anchorY * ev.height;
  return { a, b, c, d, e: a * ox + c * oy + ev.x, f: b * ox + d * oy + ev.y };
}
function scaleItem(item, sx, sy) {
  if (sx === 1 && sy === 1) return;
  const m = item.transform;
  item.transform = { a: m.a * sx, b: m.b * sy, c: m.c * sx, d: m.d * sy, e: m.e * sx, f: m.f * sy };
}

/** A clip that is cut out by a sibling takes the sibling as its stencil, and the stencil is not painted itself.
 *  A stencil that is not there leaves the clip whole. */
function applyMattes(entries) {
  const byId = new Map(entries.map((e) => [e.clip.id, e])), consumed = new Set();
  for (const entry of entries) {
    const matte = entry.clip.matte, source = matte && byId.get(matte.source);
    if (!source || source === entry) continue;
    entry.item.matte = { item: source.item, invert: matte.invert };
    consumed.add(matte.source);
  }
  return entries.filter((e) => !consumed.has(e.clip.id)).map((e) => e.item);
}

const radiiOf = (ev) => ({ tl: Math.max(ev.rTL, 0), tr: Math.max(ev.rTR, 0), br: Math.max(ev.rBR, 0), bl: Math.max(ev.rBL, 0) });
const strokeOf = (stroke, width) => (width > 0 ? { color: stroke.color, width } : null);
const ground = (clipId, width, height, fill, radius) => ({ clipId, kind: "rect", transform: { ...IDENTITY }, width, height, opacity: 1, blendMode: "normal", effects: [], mask: null, fill, stroke: null,
  radii: { tl: radius, tr: radius, br: radius, bl: radius } });

function fillAt(fill, ev, time, ctx) {
  if (fill.type === "solid") return { type: "solid", color: ev?.color ?? fill.color };
  if (fill.type === "gradient") {
    const moved = ev !== null && ev.stopOffsets !== null;
    return { type: "gradient", gradientKind: fill.gradientKind, angle: fill.angle, stops: fill.stops.map((stop, i) => {
      let { offset, color, opacity } = stop;
      if (moved && i < 16) [offset, color, opacity] = [ev.stopOffsets[i] ?? offset, ev.stopColors[i] ?? color, ev.stopOpacities[i] ?? opacity];
      return { offset: clamp01(offset), color, opacity: clamp01(opacity) };
    }) };
  }
  const asset = ctx.assets.get(fill.assetId), filled = { type: "frame", frame: null, fit: fill.fit };
  ctx.slots.push({ assetId: fill.assetId, time: asset?.kind === "video" ? Math.min(Math.max(time, 0), asset.duration ?? 0) : time, target: filled });
  return filled;
}
/** The time in a file that plays at a moment of the scene; a still is always its one picture. */
function sourceTime(clip, time, ctx) {
  const asset = ctx.assets.get(clip.assetId);
  if (asset?.kind === "image") return 0;
  let t = Math.min(clip.trim.start + clip.speed * (time - clip.timeRange.start), Math.max(clip.trim.start, clip.trim.end - 1e-4));
  if (asset?.duration != null) t = Math.min(Math.max(t, 0), asset.duration);
  return t;
}

function buildItem(clip, time, ctx, extra = []) {
  if (clip.hidden || clip.kind === "audio") return null;
  const mb = clip.motionBlur;
  if (!(mb && mb.samples >= 2 && mb.shutter > 0 && ctx.fps > 0)) return buildItemAt(clip, time, ctx, time, extra);
  // Motion blur: the clip's geometry at several moments around the frame, a video's pixels held at the frame's
  // own time. Painted over one another with weights 1, 1/2, 1/3... the samples come out as their plain average.
  const span = mb.shutter / ctx.fps, children = [];
  for (let i = 0; i < mb.samples; i++) {
    const item = buildItemAt(clip, time + span * ((i + 0.5) / mb.samples - 0.5), ctx, time, extra);
    if (!item) continue;
    item.opacity = clamp01(item.opacity * (1 / (children.length + 1)));
    item.blendMode = "normal";
    children.push(item);
  }
  if (children.length === 0) return null;
  if (children.length === 1) return Object.assign(children[0], { opacity: 1, blendMode: clip.blendMode });
  return { clipId: clip.id, kind: "motion-blur", transform: { ...IDENTITY }, width: 0, height: 0, opacity: 1, blendMode: clip.blendMode, effects: [], mask: null, children };
}

function buildItemAt(clip, time, ctx, frameTime, extra) {
  if (clip.hidden || clip.kind === "audio") return null;
  const local = time - clip.timeRange.start;
  if (clip.kind === "group" && clip.frame && local >= clip.timeRange.duration) return null;
  if (!(local >= 0 && (ctx.halfOpen ? local < clip.timeRange.duration : local <= clip.timeRange.duration))) return null;
  const ev = evalClip(clip, local, [...ctx.segments(clip), ...extra]), opacity = clamp01(ev.opacity);
  if (opacity <= 0) return null;
  if (clip.kind !== "adjustment" && (ev.width <= 0 || ev.height <= 0)) return null;
  const effects = evalEffects(clip, local), mask = clip.mask;
  if (ev.blur > 0) effects.push({ kind: "blur", params: { px: ev.blur } });
  const base = { clipId: clip.id, transform: composeMatrix(ev, clip.transform), width: ev.width, height: ev.height, opacity, blendMode: clip.blendMode, effects,
    mask: mask && mask.enabled ? { shape: mask.shape, x: ev.maskX ?? mask.x, y: ev.maskY ?? mask.y, width: ev.maskWidth ?? mask.width, height: ev.maskHeight ?? mask.height, rotation: mask.rotation,
      cornerRadius: mask.cornerRadius, feather: mask.feather, invert: mask.invert, d: mask.d } : null };
  switch (clip.kind) {
    case "rect": return { ...base, kind: "rect", fill: fillAt(clip.fill, ev, local, ctx), stroke: strokeOf(clip.stroke, ev.strokeWidth), radii: radiiOf(ev) };
    case "path": return { ...base, kind: "path", d: clip.d, morphTo: clip.morphTo, morphProgress: clamp01(ev.morphProgress), fill: clip.fill ? fillAt(clip.fill, ev, local, ctx) : null,
      stroke: strokeOf(clip.stroke, ev.strokeWidth), cap: clip.cap, dash: clip.dash, draw: clamp01(ev.drawProgress) };
    case "text": {
      const item = { ...base, kind: "text", text: clip.count && ev.number !== null ? countText(clip.count, ev.number) : clip.text, fontFamily: clip.fontFamily, fontSize: clip.fontSize, fontWeight: clip.fontWeight, italic: clip.italic, letterSpacing: clip.letterSpacing,
        lineHeight: clip.lineHeight, align: clip.align, fill: fillAt(clip.fill, ev, local, ctx), stroke: strokeOf(clip.stroke, ev.strokeWidth), textProgress: clamp01(ev.textProgress),
        textMode: ev.textMode, motion: clip.motion };
      if (clip.count) item.counts = clip.text;        // a counting text is one text to whoever reads it, named by what it lands on
      if (ev.typography !== undefined) item.typography = ev.typography;
      return item;
    }
    case "media": {
      const item = { ...base, kind: "frame", frame: null, radii: radiiOf(ev) };
      ctx.slots.push({ assetId: clip.assetId, time: sourceTime(clip, frameTime, ctx), target: item });
      return item;
    }
    case "adjustment": return { ...base, kind: "adjustment" };
    case "group": {
      let source = clip;
      if (clip.autoLayout != null && ctx.solve && layoutAnimated(clip)) {     // a frame whose layout moves is laid out for this moment
        source = ctx.solve(bakeLayout(clip, local, ctx.segments));
        base.width = source.size.width;
        base.height = source.size.height;
        base.transform = composeMatrix({ ...ev, width: base.width, height: base.height }, clip.transform);
      }
      const frame = clip.frame;
      if (frame && (frame.clip || frame.reveal)) {      // a frame that clips, or is uncovered from an edge, is masked by a box
        const edge = frame.reveal, progress = edge ? ev.revealProgress : 1;
        const width = base.width * (edge === "left" || edge === "right" || edge === "center" ? progress : 1), height = base.height * (edge === "top" || edge === "bottom" || edge === "center" ? progress : 1);
        base.mask = { shape: "rectangle", x: edge === "left" ? width / 2 : edge === "right" ? base.width - width / 2 : base.width / 2,
          y: edge === "top" ? height / 2 : edge === "bottom" ? base.height - height / 2 : base.height / 2, width, height, cornerRadius: frame.radius, rotation: 0, feather: 0, invert: false, d: null };
      }
      const flow = source.children.filter((child) => child.layoutAbsolute !== true);
      const rank = new Map((source.autoLayout?.order ?? flow.map((child) => child.id)).map((id, index) => [id, index]));
      const staggers = clip.presetAnimations.some((entry) => staggerOf(entry) !== null), entries = [];
      for (const child of source.children) {
        const index = rank.get(child.id);
        const item = buildItem(child, local, ctx, index === undefined || !staggers ? [] : staggerSegments(clip.presetAnimations, clip.timeRange.duration, child.timeRange.start, index, flow.length));
        if (item) entries.push({ clip: child, item });
      }
      const children = applyMattes(entries);
      if (frame?.background) children.unshift(ground(clip.id, base.width, base.height, fillAt(frame.background, null, local, ctx), frame.radius));
      return { ...base, kind: "group", children };
    }
    case "scene": {
      const ref = ctx.scenes.get(clip.sceneId);
      if (!ref || ctx.sceneStack.has(clip.sceneId)) return null;
      const sx = ref.width > 0 ? ev.width / ref.width : 1, sy = ref.height > 0 ? ev.height / ref.height : 1;
      const children = [ground(clip.id, ev.width, ev.height, fillAt(ref.background, null, local, ctx), 0)];
      ctx.sceneStack.add(clip.sceneId);
      for (const item of sceneItems(ref, local, ctx)) {
        scaleItem(item.item, sx, sy);
        children.push(item.item);
      }
      ctx.sceneStack.delete(clip.sceneId);
      return { ...base, kind: "group", children };
    }
  }
  return null;
}

/** The clips of a scene alive at `time`, track by track, each track's in the order they were put. */
function sceneItems(scene, time, ctx) {
  const out = [];
  for (const track of scene.tracks) {
    if (track.hidden) continue;
    for (const clip of track.clips) {
      if (clip.hidden || !(clip.timeRange.start <= time && clip.timeRange.start + Math.max(clip.timeRange.duration, 0) >= time)) continue;
      const item = buildItem(clip, time, ctx);
      if (item) out.push({ clip, item });
    }
  }
  return out;
}

/** `options`: `scale` of the output, `solve(group)` the layout of a frame at a moment, `halfOpen` whether a clip
 *  is over at its end. Gives `{ list: { width, height, time, background, items }, slots }`. */
export function buildRenderList(doc, time, options = {}) {
  const scene = doc.scenes.find((each) => each.id === (options.sceneId ?? doc.activeSceneId)) ?? doc.scenes[0];
  if (!scene) return null;
  const scale = options.scale ?? 1, cache = new Map();
  const ctx = { slots: [], sceneStack: new Set([scene.id]), fps: scene.fps, halfOpen: options.halfOpen === true, solve: options.solve ?? null,
    assets: new Map(doc.assets.map((asset) => [asset.id, asset])), scenes: new Map(doc.scenes.map((each) => [each.id, each])),
    segments(clip) {
      if (clip.presetAnimations.length === 0) return [];
      if (!cache.has(clip)) cache.set(clip, clipSegments(clip.presetAnimations, clip.timeRange.duration));
      return cache.get(clip);
    } };
  const entries = sceneItems(scene, time, ctx);
  for (const entry of entries) scaleItem(entry.item, scale, scale);
  return { list: { width: Math.round(scene.width * scale), height: Math.round(scene.height * scale), time, background: fillAt(scene.background, null, time, ctx), items: applyMattes(entries) }, slots: ctx.slots };
}
