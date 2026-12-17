// A render list painted on a 2D canvas (Skia through @napi-rs/canvas). An item is painted under its matrix with
// its opacity, blend and mask; a group that is not plain (see `drawGroup`), a soft or inverted mask, a stencil and
// a motion blur are painted on a layer of their own first and put back as one picture. Effects that are CSS
// filters (blur, brightness, a shadow...) are the canvas's own `filter`. A layer covers only what can be seen of
// its item, worked out from the item's bounds, so a small thing in a large frame costs a small layer.
import { morphAny, pathLength } from "./morph.mjs";
import { PathDataError, parsePath } from "./outline.mjs";
import { drawPlain } from "./plaintext.mjs";
import { LOOK_KINDS, SHADER_KINDS } from "./shader.mjs";

const TWO_PI = Math.PI * 2, MISSING_MEDIA = "#242424", MISSING_FILL = "#3a3a3a", LAYER_GRID = 64, HUGE = 1e9;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** A length under a millionth of a pixel is written as 0: Skia cannot read `1e-7px`. */
const cssPx = (v) => (Math.abs(v) < 1e-6 ? 0 : v);
/** How many pixels of the canvas a pixel of the film is: 2 when a 1920x1080 film is drawn at 3840x2160. A canvas
 *  filter works in the canvas's own pixels, whatever the matrix, so a film's blurs, shadows and feathers are
 *  multiplied by it to look the same at any size (`setDensity`, once a frame, before its effects are made ready). */
let density = 1;
export const setDensity = (value) => { density = Number.isFinite(value) && value > 0 ? value : 1; };
const filmPx = (v) => cssPx(v * density);
const num = (v, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

// ---- effects as CSS filters

const scalar = (term) => (params) => ({ cssFilter: term(num(params.value)) });
/** An effect's kind to what the canvas does for it: a CSS filter term, or a shadow. */
export const FILTERS = {
  "layer-blur": scalar((v) => (filmPx(v) > 0 ? `blur(${filmPx(v)}px)` : "")),
  blur: (params) => { const px = filmPx(num(params.px)); return { cssFilter: px > 0 ? `blur(${px}px)` : "" }; },
  brightness: scalar((v) => `brightness(${Math.max(v, 0)})`), contrast: scalar((v) => `contrast(${Math.max(v, 0)})`), grayscale: scalar((v) => `grayscale(${clamp01(v)})`),
  "hue-rotate": scalar((v) => `hue-rotate(${v}deg)`), invert: scalar((v) => `invert(${clamp01(v)})`), saturate: scalar((v) => `saturate(${Math.max(v, 0)})`), sepia: scalar((v) => `sepia(${clamp01(v)})`),
  "drop-shadow": (params) => ({ shadow: { offsetX: filmPx(num(params.offsetX)), offsetY: filmPx(num(params.offsetY)), blur: Math.max(filmPx(num(params.blur)), 0), color: typeof params.color === "string" ? params.color : "#000000" } }),
};
function hintFilter(hints) {
  let f = "";
  if (hints.cssFilter) f += `${hints.cssFilter.trim()} `;
  const s = hints.shadow;
  if (s) f += `drop-shadow(${cssPx(s.offsetX)}px ${cssPx(s.offsetY)}px ${Math.max(cssPx(s.blur), 0)}px ${s.color}) `;
  return f;
}
/** The canvas filter of an item's effects; "" when it has none. */
export const buildFilter = (effects) => effects.map((fx) => (fx.hints ? hintFilter(fx.hints) : "")).join("").trimEnd();

/** Every item's effects made ready. An effect the canvas has a filter for carries it (`hints`) and is applied as
 *  the item is painted. On a picture, the effects before the last that has no filter go into the picture's own
 *  pixels, in their order: a filter by a canvas, a shader by `shader(kind, frame, params)`. An effect nobody
 *  draws is left out and named in `problems`. `canvas(width, height)` makes a canvas. */
export async function resolveEffects(items, canvas, problems, shader) {
  const out = [];
  for (const item of items) {
    let next = item;
    if (item.effects.length > 0) {
      const hints = item.effects.map((fx) => FILTERS[fx.kind]?.(fx.params) ?? null), kept = [];
      let frame = item.kind === "frame" ? item.frame : null, suffix = hints.length;
      while (suffix > 0 && hints[suffix - 1]) suffix--;
      for (const [i, fx] of item.effects.entries()) {
        if (!hints[i] && !SHADER_KINDS.has(fx.kind)) problems.add(`effect "${fx.kind}": no effect is registered for this kind — skipped`);
        else if (hints[i] && (!frame || i >= suffix)) kept.push({ ...fx, hints: hints[i] });
        else if (item.kind === "adjustment" && LOOK_KINDS.has(fx.kind)) kept.push(fx);      // painted over the frame so far (drawItem)
        else if (!frame) problems.add(`effect "${fx.kind}": cannot run on a "${item.kind}" item — skipped`);
        else if (!hints[i]) frame = await shader(fx.kind, frame, fx.params);
        else {
          const filter = hintFilter(hints[i]).trimEnd();
          if (!filter) continue;
          const baked = canvas(frame.width, frame.height), ctx = baked.getContext("2d");
          ctx.filter = filter;
          ctx.drawImage(frame.native, 0, 0);
          frame = { native: baked, width: frame.width, height: frame.height };
        }
      }
      next = item.kind === "frame" ? { ...item, frame, effects: kept } : { ...item, effects: kept };
    }
    if (next.kind === "group" || next.kind === "motion-blur") next = { ...next, children: await resolveEffects(next.children, canvas, problems, shader) };
    out.push(next);
  }
  return out;
}

const hasShader = (item) => item.effects.some((effect) => SHADER_KINDS.has(effect.kind));
const treeHasShader = (item) => hasShader(item) || ((item.kind === "group" || item.kind === "motion-blur") && item.children.some(treeHasShader)) || (item.matte ? treeHasShader(item.matte.item) : false);
class ShaderRefusal extends Error {
  constructor(reason) {
    super(`native shader raster refused: ${reason}`);
  }
}

/** A shader works on pixels, so whatever carries one and is no picture yet (a box, a group, a text) is painted
 *  first, alone, in its own box, and stands in the list as that picture: its matrix, opacity, blend, mask,
 *  stencil and all its effects stay on it. What it paints must lie inside its box, or the shader would cut it.
 *  The box is painted as many pixels to its pixel as the matrices above it enlarge it on the frame (never fewer
 *  than one, at most RASTER_MOST and RASTER_SIDE a side), so a shader under a zoom or in a film drawn larger stays
 *  sharp; its picture says so (`density`), and the shader reads its size in the film's pixels.
 *  `draw(list)` paints a list on a canvas of its size and gives the canvas. */
const RASTER_MOST = 8, RASTER_SIDE = 4096;
export async function rasterizeShaderItems(list, draw, resolve, textBounds) {
  const one = async (item, above = 1) => {
    let prepared = item;
    const enlarged = above * scaleOf(item.transform);
    if (item.kind === "group" || item.kind === "motion-blur") {
      const children = [];
      for (const child of item.children) children.push(await one(child, enlarged));
      if (children.some((child, index) => child !== item.children[index])) prepared = { ...item, children };
    }
    if (prepared.matte) {
      let stencil = await one(prepared.matte.item, above);
      if (treeHasShader(stencil)) [stencil] = await resolve([stencil]);
      if (stencil !== prepared.matte.item) prepared = { ...prepared, matte: { ...prepared.matte, item: stencil } };
    }
    if (prepared.kind === "frame" || !hasShader(prepared)) return prepared;
    if (prepared.kind === "adjustment") {      // a ready look grades the frame so far (drawItem); a film's own shader needs a picture of its own
      if (prepared.effects.every((effect) => !SHADER_KINDS.has(effect.kind) || LOOK_KINDS.has(effect.kind))) return prepared;
      throw new ShaderRefusal(`adjustment clip "${prepared.clipId}" is not supported`);
    }
    if (!Number.isFinite(prepared.width) || !Number.isFinite(prepared.height) || prepared.width <= 0 || prepared.height <= 0) throw new Error(`native shader: clip "${prepared.clipId}" has invalid raster size ${prepared.width}x${prepared.height}`);
    const k = Math.max(1, Math.min(enlarged, RASTER_MOST, RASTER_SIDE / prepared.width, RASTER_SIDE / prepared.height));
    const width = Math.max(1, Math.ceil(prepared.width * k)), height = Math.max(1, Math.ceil(prepared.height * k));
    const [local] = await resolve([{ ...prepared, transform: { a: k, b: 0, c: 0, d: k, e: 0, f: 0 }, opacity: 1, blendMode: "normal", effects: [], mask: null, matte: null }]);
    const ink = itemBounds(local, { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, textBounds);      // a text's ink is known: it is shaped
    if (ink && ([ink.x, ink.y, ink.width, ink.height].some((value) => !Number.isFinite(value)) || ink.x < -1e-6 * k || ink.y < -1e-6 * k || ink.x + ink.width > (prepared.width + 1e-6) * k || ink.y + ink.height > (prepared.height + 1e-6) * k))
      throw new ShaderRefusal(`clip "${prepared.clipId}" paints outside its ${prepared.width}x${prepared.height} raster box; clip or inset child, text, stroke, and effect overflow before applying a shader`);
    const native = draw({ width, height, time: list.time, background: { type: "solid", color: "rgba(0,0,0,0)" }, items: [local] });
    return { clipId: prepared.clipId, kind: "frame", transform: prepared.transform, width: prepared.width, height: prepared.height, opacity: prepared.opacity, blendMode: prepared.blendMode,
      effects: prepared.effects, mask: prepared.mask, matte: prepared.matte, frame: { native, width, height, density: k }, radii: { tl: 0, tr: 0, br: 0, bl: 0 } };
  };
  const items = [];
  for (const item of list.items) items.push(await one(item));
  return { ...list, items };
}

// ---- how far an item paints

const SPREAD = 3;      // a gaussian is under a level of grey past three deviations
const TERM = /([a-z-]+)\(((?:[^()]|\([^()]*\))*)\)/g, COLOR_FN = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)/gi, ANY_FN = /[a-z-]+\(/i;
const PX = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:px)?$/, NUMERIC = /^[+-]?[.\d]/;
const CONTAINED = new Set(["brightness", "contrast", "grayscale", "hue-rotate", "invert", "opacity", "saturate", "sepia"]);
const pxOf = (s) => (PX.test(s.trim()) ? Math.abs(Number.parseFloat(s)) : null);
function shadowBleed(args) {
  const rest = args.replace(COLOR_FN, "");
  if (ANY_FN.test(rest)) return Infinity;
  const lengths = [];
  for (const token of rest.split(/\s+/)) {
    const px = pxOf(token);
    if (px !== null) lengths.push(px);
    else if (NUMERIC.test(token)) return Infinity;
  }
  const [dx = 0, dy = 0, blur = 0] = lengths;
  return Math.max(dx, dy) + SPREAD * blur;
}
/** Pixels a filter can paint outside the box it is set on; the terms add up. Infinity for what cannot be read. */
function filterBleed(filter) {
  if (filter.replace(TERM, "").trim() !== "") return Infinity;
  let bleed = 0;
  for (const match of filter.matchAll(TERM)) {
    if (match[1] === "blur") {
      const px = pxOf(match[2]);
      if (px === null) return Infinity;
      bleed += SPREAD * px;
    } else if (match[1] === "drop-shadow") bleed += shadowBleed(match[2]);
    else if (!CONTAINED.has(match[1])) return Infinity;
  }
  return bleed;
}

const UNBOUNDED = { x: -HUGE, y: -HUGE, width: 2 * HUGE, height: 2 * HUGE };
const compose = (m, n) => ({ a: m.a * n.a + m.c * n.b, b: m.b * n.a + m.d * n.b, c: m.a * n.c + m.c * n.d, d: m.b * n.c + m.d * n.d, e: m.a * n.e + m.c * n.f + m.e, f: m.b * n.e + m.d * n.f + m.f });
const inflate = (r, by) => ({ x: r.x - by, y: r.y - by, width: r.width + by * 2, height: r.height + by * 2 });
function intersect(a, b) {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), width = Math.min(a.x + a.width, b.x + b.width) - x, height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}
function roundOut(r) {
  const x = Math.floor(r.x), y = Math.floor(r.y);
  return { x, y, width: Math.ceil(r.x + r.width) - x, height: Math.ceil(r.y + r.height) - y };
}
function union(a, b) {
  if (!a || !b) return a ?? b;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}
/** The box (0, 0, w, h) under `m`. */
function boxBounds(m, w, h) {
  const xs = [m.e, m.a * w + m.e, m.c * h + m.e, m.a * w + m.c * h + m.e], ys = [m.f, m.b * w + m.f, m.d * h + m.f, m.b * w + m.d * h + m.f];
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
const scaleOf = (m) => Math.max(Math.abs(m.a) + Math.abs(m.c), Math.abs(m.b) + Math.abs(m.d));
const filterScale = (m) => Math.max(1, scaleOf(m));
/** A mask only takes away, so it cuts an item's bounds; an inverted one keeps what is outside and cuts nothing. */
function clipToMask(box, mask, local) {
  if (!box || !mask || mask.invert || mask.shape === "path") return box;
  const r = (mask.rotation * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r), w = Math.max(mask.width, 0), h = Math.max(mask.height, 0);
  const centred = { a: cos, b: sin, c: -sin, d: cos, e: mask.x - (cos * w - sin * h) / 2, f: mask.y - (sin * w + cos * h) / 2 };
  return intersect(box, inflate(boxBounds(compose(local, centred), w, h), SPREAD * Math.max(mask.feather, 0) * density * filterScale(local)));
}
/** What an item can paint, in the pixels of the canvas, under the matrix `m` it is drawn in; null for nothing. */
function itemBounds(item, m, textBounds) {
  if (item.kind === "adjustment") return UNBOUNDED;
  if (item.kind === "motion-blur") {
    if (item.opacity <= 0) return null;
    const local = compose(m, item.transform);
    return item.children.reduce((all, child) => union(all, itemBounds(child, local, textBounds)), null);
  }
  if (item.opacity <= 0 || item.width <= 0 || item.height <= 0) return null;
  const local = compose(m, item.transform), bleed = Math.min(filterBleed(buildFilter(item.effects)), HUGE);
  if (item.kind === "group") {
    const ink = clipToMask(item.children.reduce((all, child) => union(all, itemBounds(child, local, textBounds)), null), item.mask, local);
    return ink && inflate(ink, bleed);
  }
  if (item.kind === "text") {
    const ink = item.typography && textBounds ? textBounds(item) : undefined;      // a text nobody shaped can be anywhere
    if (ink === undefined) return UNBOUNDED;
    if (ink === null) return null;
    return clipToMask(inflate(boxBounds(compose(local, { a: 1, b: 0, c: 0, d: 1, e: ink.x, f: ink.y }), ink.width, ink.height), bleed * filterScale(local)), item.mask, local);
  }
  const stroke = (item.kind === "rect" || item.kind === "path") && item.stroke ? (item.stroke.width / 2) * scaleOf(local) : 0;
  return clipToMask(inflate(boxBounds(local, item.width, item.height), stroke + bleed * filterScale(local)), item.mask, local);
}

// ---- painting

const blendOp = (mode) => (mode === "normal" ? "source-over" : mode);
const hasRadii = (r) => r.tl > 0 || r.tr > 0 || r.br > 0 || r.bl > 0;
const needsMaskLayer = (mask) => mask !== null && (mask.feather > 0 || mask.invert);
const targetRect = (ctx) => ({ x: 0, y: 0, width: ctx.canvas.width, height: ctx.canvas.height });
const quantize = (n) => Math.ceil(n / LAYER_GRID) * LAYER_GRID;

function boxPath(ctx, w, h, r) {
  ctx.beginPath();
  if (hasRadii(r)) ctx.roundRect(0, 0, w, h, [Math.max(r.tl, 0), Math.max(r.tr, 0), Math.max(r.br, 0), Math.max(r.bl, 0)]);
  else ctx.rect(0, 0, w, h);
}
function trace(ctx, commands) {
  for (const { op, args: a } of commands) {
    if (op === "M") ctx.moveTo(a[0], a[1]);
    else if (op === "L") ctx.lineTo(a[0], a[1]);
    else if (op === "C") ctx.bezierCurveTo(a[0], a[1], a[2], a[3], a[4], a[5]);
    else if (op === "Q") ctx.quadraticCurveTo(a[0], a[1], a[2], a[3]);
    else ctx.closePath();
  }
}
/** One path on its way to another. Paths of the same commands are blended number by number, which is exact;
 *  any other two as outlines (morph.mjs). At its end a morph is the second path itself. */
function lerpPath(from, to, t) {
  const skeleton = (commands) => commands.map((c) => c.op).join(""), p = clamp01(t);
  if (skeleton(from) !== skeleton(to)) return p >= 1 ? to : morphAny(from, to, p);
  return from.map((cmd, i) => ({ op: cmd.op, args: cmd.args.map((a, k) => a + (to[i].args[k] - a) * p) }));
}
/** The mask's shape as the current path, in the item's own coordinates. A path that cannot be read masks nothing. */
function maskPath(ctx, mask) {
  const r = (mask.rotation * Math.PI) / 180, hw = Math.max(mask.width, 0) / 2, hh = Math.max(mask.height, 0) / 2;
  ctx.translate(mask.x, mask.y);
  if (r !== 0) ctx.rotate(r);
  ctx.beginPath();
  if (mask.shape === "path") {
    let commands = null;
    try { commands = mask.d === null ? null : parsePath(mask.d); } catch { commands = null; }
    if (commands) trace(ctx, commands);
    else ctx.rect(-1e6, -1e6, 2e6, 2e6);
  } else if (mask.shape === "ellipse") ctx.ellipse(0, 0, hw, hh, 0, 0, TWO_PI);
  else if (mask.cornerRadius > 0) ctx.roundRect(-hw, -hh, hw * 2, hh * 2, Math.min(mask.cornerRadius, hw, hh));
  else ctx.rect(-hw, -hh, hw * 2, hh * 2);
  if (r !== 0) ctx.rotate(-r);
  ctx.translate(-mask.x, -mask.y);
}
function colorWithAlpha(color, alpha) {
  if (alpha >= 1) return color;
  const m = /^#([0-9a-f]{3,8})$/i.exec(color), hex = m?.[1];
  if (!hex || ![3, 4, 6, 8].includes(hex.length)) return color;
  const short = hex.length < 6, part = (i) => parseInt(short ? hex[i] + hex[i] : hex.slice(i * 2, i * 2 + 2), 16);
  const hex2 = (n) => Math.round(Math.min(Math.max(n, 0), 255)).toString(16).padStart(2, "0");
  const a = ((hex.length === 4 || hex.length === 8 ? part(3) : 255) / 255) * clamp01(alpha), rgb = `#${hex2(part(0))}${hex2(part(1))}${hex2(part(2))}`;
  return a >= 1 ? rgb : `${rgb}${hex2(a * 255)}`;
}

/** `canvas(width, height)` makes a canvas; `texts` is the geometry of every text item (shapedtext.mjs). */
export function paint(list, target, canvas, texts, look = null) {
  const textBounds = (item) => texts.get(item)?.bounds, lineMetrics = new Map();

  function setFill(ctx, fill, w, h) {
    if (fill.type === "solid") { ctx.fillStyle = fill.color; return; }
    if (fill.type === "gradient") {
      let g;
      if (fill.gradientKind === "radial") g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
      else {
        const a = (fill.angle * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), hl = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
        g = ctx.createLinearGradient(w / 2 - dx * hl, h / 2 - dy * hl, w / 2 + dx * hl, h / 2 + dy * hl);
      }
      for (const stop of fill.stops) try { g.addColorStop(clamp01(stop.offset), colorWithAlpha(stop.color, clamp01(stop.opacity))); } catch { /* a colour the canvas cannot read is left out */ }
      ctx.fillStyle = g;
      return;
    }
    const frame = fill.frame, pattern = frame && frame.width > 0 && frame.height > 0 ? ctx.createPattern(frame.native, "no-repeat") : null;
    if (!pattern) { ctx.fillStyle = MISSING_FILL; return; }
    ctx.imageSmoothingQuality = "medium";
    let sx = w / frame.width, sy = h / frame.height;
    if (fill.fit === "cover") sx = sy = Math.max(sx, sy);
    else if (fill.fit === "contain") sx = sy = Math.min(sx, sy);
    pattern.setTransform({ a: sx, b: 0, c: 0, d: sy, e: (w - frame.width * sx) / 2, f: (h - frame.height * sy) / 2 });
    ctx.fillStyle = pattern;
  }

  /** A layer over `visible` (already cut to the canvas), cleared and put in the canvas's own pixels. */
  function layerFor(ctx, visible) {
    const rect = roundOut(visible), surface = canvas(Math.max(1, Math.min(quantize(rect.width), ctx.canvas.width)), Math.max(1, Math.min(quantize(rect.height), ctx.canvas.height)));
    const sctx = surface.getContext("2d"), base = ctx.getTransform();
    sctx.save();
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.translate(-rect.x, -rect.y);
    sctx.transform(base.a, base.b, base.c, base.d, base.e, base.f);
    return { canvas: surface, ctx: sctx, x: rect.x, y: rect.y };
  }
  function putLayer(ctx, layer, opacity, blend, filter) {
    layer.ctx.restore();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = opacity;
    if (blend !== "normal") ctx.globalCompositeOperation = blendOp(blend);
    if (filter) ctx.filter = filter;
    ctx.drawImage(layer.canvas, layer.x, layer.y);
    ctx.restore();
  }
  /** What is on the layer kept only inside the mask (outside it when inverted), through a blur when feathered. */
  function punchMask(sctx, mask) {
    sctx.save();
    sctx.filter = filmPx(mask.feather) > 0 ? `blur(${filmPx(mask.feather)}px)` : "none";
    sctx.globalCompositeOperation = mask.invert ? "destination-out" : "destination-in";
    sctx.fillStyle = "#ffffff";
    maskPath(sctx, mask);
    sctx.fill();
    sctx.restore();
  }

  function drawContent(ctx, item) {
    if (item.kind === "rect") {
      boxPath(ctx, item.width, item.height, item.radii);
      setFill(ctx, item.fill, item.width, item.height);
      ctx.fill();
      if (item.stroke) {
        ctx.lineWidth = item.stroke.width;
        ctx.strokeStyle = item.stroke.color;
        ctx.stroke();
      }
    } else if (item.kind === "path") {
      let commands;
      try {
        const from = parsePath(item.d);
        commands = item.morphTo && item.morphProgress > 0 ? lerpPath(from, parsePath(item.morphTo), item.morphProgress) : from;
      } catch (error) {
        if (error instanceof PathDataError) return;     // a shape that cannot be read is better absent than guessed
        throw error;
      }
      ctx.beginPath();
      trace(ctx, commands);
      // A line that draws itself: its stroke from its start to a share of its length, its fill once it is whole.
      const drawn = item.draw ?? 1;
      if (item.fill && drawn >= 1) {
        setFill(ctx, item.fill, item.width, item.height);
        ctx.fill();
      }
      if (item.stroke && item.stroke.width > 0 && drawn > 0) {
        ctx.lineWidth = item.stroke.width;
        ctx.strokeStyle = item.stroke.color;
        ctx.lineCap = item.cap;
        if (drawn < 1) {
          const length = pathLength(commands);
          ctx.setLineDash([length * drawn, length + item.stroke.width * 2]);
        } else ctx.setLineDash(item.dash.length > 0 ? [...item.dash] : []);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else if (item.kind === "text" && !item.typography) {      // a family by its name alone: the canvas's own text
      setFill(ctx, item.fill, item.width, item.height);
      drawPlain(ctx, item, lineMetrics);
    } else if (item.kind === "text") {
      const geometry = texts.get(item);
      if (!geometry) throw new Error(`typography: clip ${item.clipId} was not prepared`);
      setFill(ctx, item.fill, item.width, item.height);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      const stroke = item.stroke && item.stroke.width > 0 ? item.stroke : null;
      if (stroke) {
        ctx.lineWidth = stroke.width * 2;
        ctx.strokeStyle = stroke.color;
      } else if (!geometry.complete) {       // a text being drawn by a pen is a hairline of its own colour
        ctx.lineWidth = 1;
        ctx.strokeStyle = ctx.fillStyle;
      }
      for (const token of geometry.tokens) {
        if (token.opacity <= 0 || token.contours.length === 0 || token.strokeScale === 0) continue;
        ctx.save();
        ctx.globalAlpha *= token.opacity;
        ctx.lineWidth *= token.strokeScale;
        ctx.beginPath();
        for (const { points, closed } of token.contours) {
          if (!points.length) continue;
          ctx.moveTo(points[0][0], points[0][1]);
          for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
          if (closed) ctx.closePath();
        }
        if (stroke || !geometry.complete) ctx.stroke();
        if (geometry.complete) ctx.fill();
        ctx.restore();
      }
    } else if (item.kind === "frame") {
      if (hasRadii(item.radii)) {
        boxPath(ctx, item.width, item.height, item.radii);
        ctx.clip();
      }
      if (item.frame) {
        ctx.imageSmoothingQuality = "medium";
        ctx.drawImage(item.frame.native, 0, 0, item.width, item.height);
      } else {
        ctx.fillStyle = MISSING_MEDIA;
        ctx.fillRect(0, 0, item.width, item.height);
      }
    }
  }

  function drawItem(ctx, item) {
    const m = item.transform;
    if (item.kind === "adjustment") {
      // Everything painted so far goes through the layer's filter once more: over the whole frame, or inside the
      // layer's box or mask (how a frosted card blurs only what lies under it).
      const opacity = clamp01(item.opacity), filter = buildFilter(item.effects), boxed = item.width > 0 && item.height > 0;
      const looks = look ? item.effects.filter((fx) => !fx.hints && LOOK_KINDS.has(fx.kind)) : [];
      if ((!filter && looks.length === 0) || opacity <= 0) return;
      // Looks first, each over the whole of what is painted so far; the layer's box or mask says where the result shows.
      let graded = null;
      for (const fx of looks) graded = look(fx.kind, graded ?? { native: ctx.canvas, width: ctx.canvas.width, height: ctx.canvas.height, density }, fx.params);
      ctx.save();
      if (item.mask || boxed) {
        ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
        if (item.mask) maskPath(ctx, item.mask);
        else {
          ctx.beginPath();
          ctx.rect(0, 0, item.width, item.height);
        }
        ctx.clip();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = opacity;
      if (graded) {
        if (opacity >= 1) ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);       // the graded picture takes the place of what was there
        ctx.drawImage(graded.native, 0, 0);
      }
      if (filter) {
        ctx.filter = filter;
        ctx.drawImage(ctx.canvas, 0, 0);
      }
      ctx.restore();
      return;
    }
    if (item.kind === "motion-blur") {
      // The samples carry the weights of a running average, so the layer comes out as their plain average, and
      // goes back as one picture with the clip's own blend.
      const opacity = clamp01(item.opacity);
      if (opacity <= 0 || item.children.length === 0) return;
      const layer = layerFor(ctx, targetRect(ctx));
      layer.ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
      for (const child of item.children) drawItem(layer.ctx, child);
      putLayer(ctx, layer, opacity, item.blendMode, buildFilter(item.effects));
      return;
    }
    if (item.matte) {
      // The item on one layer, its stencil on another, and the item kept where the stencil has ink (where it
      // has none, when inverted). A stencil of several things cuts as all of them together.
      const content = { ...item, matte: null }, region = targetRect(ctx);
      if (item.kind === "text" && texts.has(item)) texts.set(content, texts.get(item));
      const layer = layerFor(ctx, region), stencil = layerFor(ctx, region);
      drawItem(layer.ctx, content);
      drawItem(stencil.ctx, item.matte.item);
      stencil.ctx.restore();
      layer.ctx.save();
      layer.ctx.setTransform(1, 0, 0, 1, 0, 0);
      layer.ctx.globalCompositeOperation = item.matte.invert ? "destination-out" : "destination-in";
      layer.ctx.drawImage(stencil.canvas, stencil.x - layer.x, stencil.y - layer.y);
      layer.ctx.restore();
      putLayer(ctx, layer, 1, "normal", "");
      return;
    }
    const opacity = clamp01(item.opacity);
    if (opacity <= 0 || item.width <= 0 || item.height <= 0) return;
    const ink = itemBounds(item, ctx.getTransform(), textBounds), visible = ink && intersect(ink, targetRect(ctx));
    if (!visible) return;
    const filter = buildFilter(item.effects), mask = item.mask;
    if (item.kind === "group") {
      // A plain group paints its children in place. One with an opacity, a blend, a filter or a soft mask is one
      // picture: painted on a layer, then put back whole.
      if (!(opacity < 1 || item.blendMode !== "normal" || filter !== "" || needsMaskLayer(mask))) {
        ctx.save();
        ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
        if (mask) {
          maskPath(ctx, mask);
          ctx.clip();
        }
        for (const child of item.children) drawItem(ctx, child);
        ctx.restore();
        return;
      }
      const layer = layerFor(ctx, visible);
      layer.ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
      for (const child of item.children) drawItem(layer.ctx, child);
      if (mask) punchMask(layer.ctx, mask);
      putLayer(ctx, layer, opacity, item.blendMode, filter);
      return;
    }
    if (needsMaskLayer(mask)) {
      const layer = layerFor(ctx, visible);
      layer.ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
      layer.ctx.save();
      if (filter) layer.ctx.filter = filter;
      drawContent(layer.ctx, item);
      layer.ctx.restore();
      punchMask(layer.ctx, mask);
      putLayer(ctx, layer, opacity, item.blendMode, "");
      return;
    }
    ctx.save();
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    ctx.globalAlpha = opacity;
    if (item.blendMode !== "normal") ctx.globalCompositeOperation = blendOp(item.blendMode);
    if (mask) {
      maskPath(ctx, mask);
      ctx.clip();
    }
    if (filter) ctx.filter = filter;
    drawContent(ctx, item);
    ctx.restore();
  }

  const ctx = target.getContext("2d");
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, target.width, target.height);
  ctx.beginPath();
  ctx.rect(0, 0, list.width, list.height);
  ctx.clip();
  setFill(ctx, list.background, list.width, list.height);
  ctx.fillRect(0, 0, list.width, list.height);
  for (const item of list.items) drawItem(ctx, item);
  ctx.restore();
}
