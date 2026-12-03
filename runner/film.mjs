// The harness's wrapper around a project's film script (source/film.js), run by the engine as a build script.
// The film script declares the film and nothing else: where the compiled project is written, which
// frames are drawn and what is rendered are the worker's, so the script's own frame() and render()
// calls do nothing. Prints one line `HARNESS {...}` with the film's facts, and `FRAME {...}` per frame.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import film from "./__film__.js";

// A text is drawn in one script with one font (unless it names fonts to fall back on), and the engine says so only when it draws the frame the text is on.
// Said here, when the film is built, so `harness validate` and a publish name the text before anything is drawn.
const SCRIPT_NAMES = { Latn: "Latin", Cyrl: "Cyrillic", Arab: "Arabic", Grek: "Greek", Hebr: "Hebrew", Thai: "Thai", Deva: "Devanagari", Hang: "Hangul", Hira: "Hiragana", Kana: "Katakana", Hani: "Han" };
const scriptOf = (ch) => Object.keys(SCRIPT_NAMES).find((tag) => new RegExp(`\\p{Script=${SCRIPT_NAMES[tag]}}`, "u").test(ch));
const hex = (ch) => "U+" + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, "0");

/** The characters a font file of the font library holds, by file name: [[from, to], ...]. */
function fontRanges() {
  const out = new Map();
  try {
    for (const f of JSON.parse(fs.readFileSync("assets/fonts/fonts.json", "utf8"))) {
      if (!f.unicodeRange) continue;
      out.set(f.url.split("/").pop(), f.unicodeRange.split(",").map((r) => r.trim().replace(/^U\+/i, "").split("-").map((h) => parseInt(h, 16))).map(([a, b]) => [a, b ?? a]));
    }
  } catch { /* a project with no library fonts */ }
  return out;
}

function textProblems(doc) {
  const fonts = new Map((doc.assets || []).map((a) => [a.id, a.name])), ranges = fontRanges(), problems = [];
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    if (node.kind === "text" && node.typography && typeof node.text === "string") {
      const script = node.typography.script || "Latn", shown = JSON.stringify(node.text.length > 40 ? node.text.slice(0, 40) + "..." : node.text);
      let allowed = null;
      try { allowed = new RegExp(`^[\\p{Script_Extensions=${script}}\\p{Script_Extensions=Common}\\p{Script_Extensions=Inherited}]$`, "u"); } catch { /* the engine names a script it does not know */ }
      // a text with fonts to fall back on is set by several fonts, so its scripts may be several and a character
      // is missing only when none of its fonts holds it
      const spare = (node.typography.fallback || []).map((id) => ranges.get(fonts.get(id)));
      const alien = allowed && !spare.length && [...node.text].find((ch) => !allowed.test(ch));
      const file = fonts.get(node.typography.fontAssetId), own = ranges.get(file), held = own && spare.every(Boolean) && [...own, ...spare.flat()];
      const missing = held && [...node.text].find((ch) => !/\s/u.test(ch) && !held.some(([a, b]) => ch.codePointAt(0) >= a && ch.codePointAt(0) <= b));
      if (alien) {
        const other = scriptOf(alien);
        problems.push(`the text ${shown} has ${other ? SCRIPT_NAMES[other] + " letters" : `"${alien}" (${hex(alien)})`} and is drawn as ${SCRIPT_NAMES[script] || script}: write it with the kit (k.T, k.rise, k.type), which sets a text's script and lays out a line of two scripts`
          + (other ? `, or give your own text() typography.script: "${other}" and one script a text` : ""));
      } else if (missing) {
        problems.push(`the text ${shown}: the font file ${file}${spare.length ? " and the fonts it falls back on have" : " has"} no "${missing}" (${hex(missing)}). `
          + (/-all-/.test(file) ? "Take a family that has it (`harness fonts list`, `harness fonts add <family>`), or write the text without it" : "Use the family's whole file, <family>-all-normal.woff2 (`harness fonts add <family>` brings it and names it)"));
      }
    }
    for (const value of Object.values(node)) if (value && typeof value === "object") visit(value);
  };
  visit(doc.scenes || []);
  return [...new Set(problems)];
}

/** The film has something to hear: a sound placed on its timeline, or a video placed with its sound on.
 *  A file that was added and never placed is not heard, and a video inside a scene plays muted. */
function heard(doc) {
  const kinds = new Map((doc.assets || []).map((a) => [a.id, a.kind]));
  let found = false;
  const visit = (node) => {
    if (found || !node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    const sounding = node.muted !== true && node.volume !== 0 && node.hidden !== true;
    if (sounding && node.assetId && (node.kind === "audio" || (kinds.get(node.assetId) === "video" && node.muted === false))) { found = true; return; }
    for (const value of Object.values(node)) if (value && typeof value === "object") visit(value);
  };
  visit(doc.scenes || []);
  return found;
}

/** The film's scenes as it was composed: every `p.compose` with its name, where it starts, how long it is and
 *  the words on it, in the order they were written. What the user's storybook is written from. */
function scenesOf(doc) {
  const out = [];
  const words = (node, into) => {
    if (Array.isArray(node)) return node.forEach((n) => words(n, into));
    if (!node || typeof node !== "object") return;
    if (node.kind === "text" && typeof node.text === "string" && node.text.trim()) into.push(node.text);
    for (const key of ["children"]) if (node[key]) words(node[key], into);
  };
  for (const scene of doc.scenes || []) for (const track of scene.tracks || []) for (const clip of track.clips || []) {
    if (clip.kind === "audio" || !clip.timeRange) continue;
    const said = [];
    words(clip, said);
    out.push({ name: String(clip.name || ""), at: clip.timeRange.start, dur: clip.timeRange.duration, words: said.slice(0, 40).map((w) => w.slice(0, 200)) });
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 60);
}

/** How wide a character of a library font is, as a share of the size, by weight: the widths the font library
 *  measured (assets/fonts/<file>.json, the ones the kit's `width` reads), by file name. */
function fontWidths() {
  const out = new Map();
  try {
    for (const f of JSON.parse(fs.readFileSync("assets/fonts/fonts.json", "utf8"))) {
      if (!f.metrics) continue;
      const { advances } = JSON.parse(fs.readFileSync("assets/fonts/" + f.metrics, "utf8"));
      const tables = Object.entries(advances).map(([weight, runs]) => {
        const widths = new Map();
        for (const [first, list] of runs) list.forEach((w, i) => widths.set(first + i, w / 1000));
        return [Number(weight), widths];
      }).sort((a, b) => a[0] - b[0]);
      const [[lo, light], [hi, bold]] = [tables[0], tables[tables.length - 1]];
      out.set(f.url.split("/").pop(), (ch, weight) => {
        const code = ch.codePointAt(0), a = light.get(code) ?? 0.6, b = bold.get(code) ?? a;
        return hi === lo ? a : a + (b - a) * Math.min(1, Math.max(0, (weight - lo) / (hi - lo)));
      });
    }
  } catch { /* fonts the library did not measure: their texts are not measured either */ }
  return out;
}

/** Where every text of the film stands at rest and how large it is: [{ text, scene, size, left, right, top, bottom }]
 *  in the frame's pixels, `left` and `right` only for a text whose width is known (a library font, no Arabic,
 *  nothing above it that scales, turns or redraws it). A scene whose root grows over its life (the kit's slow
 *  push) is measured at its largest, where a text near the edge goes furthest: `grown` is that scale and
 *  `pivot` the point it grows around. The
 *  worker holds these against the layout norms. */
function textsOf(doc, boxes = [], rooms = new Map(), deep = false, plates = []) {
  const fonts = new Map((doc.assets || []).map((a) => [a.id, a.name])), widths = fontWidths(), out = [];
  let zoom = null;   // the scene root's largest scale and the point it grows around
  const grow = (x, y) => (zoom ? [zoom.cx + (x - zoom.cx) * zoom.s, zoom.cy + (y - zoom.cy) * zoom.s] : [x, y]);
  // What stands in every card, for how much of it is empty: its box and the box around everything in it.
  const room = (card) => rooms.get(card.map(Math.round).join());
  let stage = null;   // the scene's own size: a box nearly as large is a ground, not a card
  const holds = (card, x0, y0, x1, y1) => {
    const r = card && room(card);
    if (!r) return;
    // What hangs over the card's edge (a badge on a corner) fills it only up to its edge.
    [x0, y0, x1, y1] = [Math.max(x0, card[0]), Math.max(y0, card[1]), Math.min(x1, card[2]), Math.min(y1, card[3])];
    r.union = r.union ? [Math.min(r.union[0], x0), Math.min(r.union[1], y0), Math.max(r.union[2], x1), Math.max(r.union[3], y1)] : [x0, y0, x1, y1];
  };
  const visit = (node, ox, oy, scene, placed, cards = [], root = false) => {
    if (!node || typeof node !== "object" || node.hidden) return;
    const card = cards[cards.length - 1] || null;
    const t = node.transform || {}, size = node.size || {};
    const left = ox + (t.x || 0) - (t.anchorX || 0) * (size.width || 0), top = oy + (t.y || 0) - (t.anchorY || 0) * (size.height || 0);
    // What is scaled, turned or drawn again by an effect does not stand where its numbers say.
    const still = placed && (t.scaleX ?? 1) === 1 && (t.scaleY ?? 1) === 1 && !(t.rotation || 0) && !(node.effects || []).length;
    if (node.opacity === 0) {
      // Not seen at rest: no text to hold, but what comes in later fills its card all the same.
      if (still && size.width && size.height && (node.animations || []).some((a) => a.property === "opacity")) holds(card, left, top, left + size.width, top + size.height);
      return;
    }
    if (still && size.width && size.height && ["rect", "path", "media"].includes(node.kind)) holds(card, left, top, left + size.width, top + size.height);
    if (node.kind === "text" && typeof node.text === "string" && node.text.trim()) {
      const item = { text: node.text.length > 40 ? node.text.slice(0, 40) + "..." : node.text, scene, size: node.fontSize, ...(card ? { inCard: true } : {}) };
      Object.defineProperty(item, "node", { value: node });   // for when it shows (`showings`), left out of the printed facts
      const advance = widths.get(fonts.get(node.typography?.fontAssetId));
      if (still && advance && !/\p{Script=Arabic}/u.test(node.text)) {
        const weight = node.typography?.axes?.wght ?? node.fontWeight ?? 400, lines = node.text.split("\n");
        const each = lines.map((line) => [...line].reduce((sum, ch) => sum + advance(ch, weight) * node.fontSize + (node.letterSpacing || 0), 0));
        const wide = Math.max(...each);
        const span = Math.min(wide, size.width || wide);   // a text wider than its box is wrapped inside it, into more lines
        const rows = size.width ? each.reduce((n, w) => n + Math.max(1, Math.ceil(w / size.width - 1e-6)), 0) : lines.length;
        const start = node.align === "center" ? left + ((size.width || span) - span) / 2 : node.align === "right" ? left + (size.width || span) - span : left;
        const end = top + rows * node.fontSize * (node.lineHeight || 1.12);
        if (card) {
          item.card = card.map(Math.round);
          item.cards = cards.map((c) => c.map(Math.round).join());
          // A text inside a box with a ground of its own (a card, a bubble, a window) is read against it: past its edge it spills out.
          const spill = { right: start + span - card[2], left: card[0] - start, bottom: end - card[3], top: card[1] - top };
          const side = Object.keys(spill).reduce((a, b) => (spill[b] > spill[a] ? b : a));
          if (spill[side] > 2) item.spills = { side, by: Math.round(spill[side]) };
        }
        holds(card, start, top, start + span, end);
        const [x0, y0] = grow(start, top), [x1, y1] = grow(start + span, end);
        Object.assign(item, { left: Math.round(x0), right: Math.round(x1), top: Math.round(y0), bottom: Math.round(y1), ...(zoom ? { grown: +zoom.s.toFixed(3), pivot: [zoom.cx, zoom.cy] } : {}) });
      }
      if (card && !("left" in item)) { const r = room(card); if (r) r.unknown = true; }
      out.push(item);
    }
    const ground = !root && node.kind === "group" && node.frame && node.frame.background && still && size.width && size.height;
    const box = ground ? [left, top, left + size.width, top + size.height] : null;
    if (box) {
      const key = box.map(Math.round).join();
      if (card) {
        const [x0, y0] = grow(box[0], box[1]), [x1, y1] = grow(box[2], box[3]);
        plates.push(Object.defineProperty({ scene, key, within: cards.map((c) => c.map(Math.round).join()), what: wordsIn(node), left: x0, top: y0, right: x1, bottom: y1 },
          "node", { value: node }));
      }
      const ground = stage && (size.width >= 0.9 * stage.width || size.height >= 0.9 * stage.height);
      if (!rooms.has(key)) rooms.set(key, { scene, box: box.map(Math.round), what: wordsIn(node), union: null, ...(ground ? { unknown: true } : {}) });
      holds(card, ...box);
    }
    if (box && card) {
      // A box with a ground of its own inside another (a pill, a tooltip in a card) that runs out of it.
      const [x0, y0] = grow(box[0], box[1]), [x1, y1] = grow(box[2], box[3]), [c0, d0] = grow(card[0], card[1]), [c1, d1] = grow(card[2], card[3]);
      const out = { right: x1 - c1, left: c0 - x0, bottom: y1 - d1, top: d0 - y0 };
      const side = Object.keys(out).reduce((a, b) => (out[b] > out[a] ? b : a));
      if (out[side] > 0) boxes.push({ scene, side, by: Math.round(out[side]), what: wordsIn(node) });
    }
    // The engine writes where its auto layout put every child (Yoga's positions), so a laid-out child is placed as much as any.
    // (a kit of an older level keeps the older reading, which never measured them: its films built before are built still).
    for (const child of node.children || []) visit(child, left, top, scene, still && (deep || !node.autoLayout), box ? [...cards, box] : cards);
  };
  for (const scene of doc.scenes || []) for (const track of scene.tracks || []) for (const clip of track.clips || []) {
    if (clip.kind === "audio") continue;
    const t = clip.transform || {};
    const peak = Math.max(1, ...(clip.animations || []).filter((a) => a.property === "scale").flatMap((a) => (a.keyframes || []).map((k) => Number(k.value) || 1)));
    zoom = peak > 1.001 ? { s: peak, cx: t.x || 0, cy: t.y || 0 } : null;
    stage = clip.size || null;
    visit({ ...clip, animations: [] }, 0, 0, String(clip.name || ""), true, [], true);
  }
  return out.slice(0, 400);
}

/** The first words inside a node, to name it by: a pill by its label. */
function wordsIn(node) {
  if (!node || typeof node !== "object") return null;
  if (node.kind === "text" && typeof node.text === "string" && node.text.trim()) return node.text.length > 40 ? node.text.slice(0, 40) + "..." : node.text;
  for (const child of node.children || []) {
    const found = wordsIn(child);
    if (found) return found;
  }
  return null;
}

// A text the film draws something solid over: a picture's frame laid on a countdown, a card that comes in over a label
// and stays. Nothing is lit there but the box over it, so the words are lost; a trial film hid a "10s" under its
// preview for four seconds and the layout checks, which hold texts to their cards and to each other, never saw it
//. Read from the built film at every twentieth of a second: where each node is then, how much of it shows
// (its opacity and every box's above it) and what its clipping boxes leave of it; a node that is scaled or turned then
// is not read. A text at least half seen, three fifths covered by a solid box drawn after it for a quarter of a second.
const HIDE_STEP = 0.05, HIDE_RUN = 5, HIDE_SHARE = 0.6;
function solid(paint) {
  if (!paint || paint.type !== "solid") return false;
  const c = String(paint.color || "").trim();
  const hex = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c);
  if (hex) return !hex[1] || parseInt(hex[1], 16) >= 252;
  const rgba = /^rgba\([^)]*,\s*([\d.]+)\s*\)$/i.exec(c);
  return rgba ? Number(rgba[1]) >= 0.99 : /^rgb\(/i.test(c);
}
function valueAt(node, property, t, fallback) {
  const a = (node.animations || []).find((x) => x.property === property);
  const keys = a && a.keyframes;
  if (!keys || !keys.length) return fallback;
  if (t <= keys[0].time) return Number(keys[0].value);
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i].time) {
      const k0 = keys[i - 1], k1 = keys[i];
      if (k0.easing && k0.easing.kind === "hold") return Number(k0.value);
      const f = (t - k0.time) / Math.max(1e-6, k1.time - k0.time);
      return Number(k0.value) + (Number(k1.value) - Number(k0.value)) * f;
    }
  }
  return Number(keys[keys.length - 1].value);
}
const saysAlso = (node, words) => !!node && typeof node === "object" && (node.text === words || (node.children || []).some((c) => saysAlso(c, words)));
/** Every node of a scene's clip with its place in the paint order, its life in the scene and the nodes above it. */
function nodesOf(clip) {
  const nodes = [];
  let order = 0;
  const collect = (node, t0, t1, chain, root = false) => {
    if (!node || typeof node !== "object" || node.hidden) return;
    const range = node.timeRange || {}, start = root ? 0 : t0 + (range.start || 0);
    const end = root ? t1 : Math.min(t1, typeof range.duration === "number" ? start + range.duration : t1);
    if (end <= start) return;
    const entry = { node, start, end, chain: [...chain], order: order++, root };
    nodes.push(entry);
    for (const child of node.children || []) collect(child, start, end, [...chain, entry]);
  };
  collect(clip, 0, (clip.timeRange || {}).duration || 0, [], true);
  return nodes;
}

/** How much of a node shows at `t`: its opacity and every box's above it, 0 outside its life or theirs. */
function shownAt(e, t) {
  let alpha = 1;
  for (const step of [...e.chain, e]) {
    if (t < step.start || t >= step.end) return 0;
    alpha *= (step.node.opacity ?? 1) * valueAt(step.node, "opacity", t - step.start, 1);
  }
  return alpha;
}

// Two texts, or a text and a box, laid on each other are a broken layout only if they show at once: a status line whose
// words change ("Building 4 scenes", then "4 scenes ready" in their place) is one place said twice. A trial agent was
// refused for it twice and moved its words apart. When each text and box of a card shows at least half,
// read at every twentieth of a second: the sample numbers, by node.
function showings(doc) {
  const out = new Map();
  for (const scene of doc.scenes || []) for (const track of scene.tracks || []) for (const clip of track.clips || []) {
    if (clip.kind === "audio") continue;
    for (const e of nodesOf(clip)) {
      if (!(e.node.kind === "text" || (e.node.kind === "group" && e.node.frame && e.node.frame.background))) continue;
      const seen = new Set();
      for (let i = Math.ceil(e.start / HIDE_STEP); i * HIDE_STEP < e.end; i++) if (shownAt(e, i * HIDE_STEP) >= 0.5) seen.add(i);
      out.set(e.node, seen);
    }
  }
  return out;
}

/** Whether two nodes ever show at once; a node not read is taken to show whenever the other does. */
function together(seen, a, b) {
  const x = a && seen.get(a), y = b && seen.get(b);
  if (!x || !y) return true;
  for (const i of x) if (y.has(i)) return true;
  return false;
}

function hiddenTexts(doc) {
  const out = [];
  for (const scene of doc.scenes || []) for (const track of scene.tracks || []) for (const clip of track.clips || []) {
    if (clip.kind === "audio") continue;
    const nodes = nodesOf(clip);
    // Where a node is at `t` and how much of it shows: null when it is not there, scaled or turned.
    const at = (e, t) => {
      if (t < e.start || t >= e.end) return null;
      let x = 0, y = 0, alpha = 1, clipBox = null;
      for (const step of [...e.chain, e]) {
        if (t < step.start || t >= step.end) return null;
        const n = step.node, tr = n.transform || {}, local = t - step.start;
        const w = valueAt(n, "width", local, (n.size || {}).width || 0), h = valueAt(n, "height", local, (n.size || {}).height || 0);
        if (!step.root) {
          const sx = (tr.scaleX ?? 1) * valueAt(n, "scale", local, 1) * valueAt(n, "scaleX", local, 1), sy = (tr.scaleY ?? 1) * valueAt(n, "scale", local, 1) * valueAt(n, "scaleY", local, 1);
          if (Math.abs(sx - 1) > 0.01 || Math.abs(sy - 1) > 0.01 || Math.abs((tr.rotation || 0) + valueAt(n, "rotation", local, 0)) > 0.5 || (n.effects || []).length) return null;
          x += (tr.x || 0) - (tr.anchorX || 0) * w + valueAt(n, "offsetX", local, 0);
          y += (tr.y || 0) - (tr.anchorY || 0) * h + valueAt(n, "offsetY", local, 0);
        }
        alpha *= (n.opacity ?? 1) * valueAt(n, "opacity", local, 1);
        if (alpha <= 0.01) return null;
        if (step !== e && n.frame && n.frame.clip) clipBox = clipBox ? [Math.max(clipBox[0], x), Math.max(clipBox[1], y), Math.min(clipBox[2], x + w), Math.min(clipBox[3], y + h)] : [x, y, x + w, y + h];
        if (step === e) {
          let box = [x, y, x + w, y + h];
          if (clipBox) box = [Math.max(box[0], clipBox[0]), Math.max(box[1], clipBox[1]), Math.min(box[2], clipBox[2]), Math.min(box[3], clipBox[3])];
          return box[2] - box[0] > 1 && box[3] - box[1] > 1 ? { box, alpha } : null;
        }
      }
      return null;
    };
    const texts = nodes.filter((e) => e.node.kind === "text" && typeof e.node.text === "string" && e.node.text.trim());
    const covers = nodes.filter((e) => !e.root && ((e.node.kind === "rect" && solid(e.node.fill)) || (e.node.kind === "group" && e.node.frame && solid(e.node.frame.background))));
    for (const text of texts) {
      for (const cover of covers) {
        // A box that holds the same words is the same piece in another state (a button swapped for its pressed self).
        if (cover.order < text.order || text.chain.includes(cover) || saysAlso(cover.node, text.node.text)) continue;
        const from = Math.max(text.start, cover.start), to = Math.min(text.end, cover.end);
        let run = 0, first = null, last = null, best = null;
        for (let t = Math.ceil(from / HIDE_STEP) * HIDE_STEP; t < to; t += HIDE_STEP) {
          const a = at(text, t), b = a && at(cover, t);
          const w = b ? Math.min(a.box[2], b.box[2]) - Math.max(a.box[0], b.box[0]) : 0, h = b ? Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]) : 0;
          const covered = b && w > 0 && h > 0 && a.alpha >= 0.5 && b.alpha >= 0.95 && w * h >= HIDE_SHARE * (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]);
          if (covered) { run += 1; first ??= t; last = t; } else { if (run >= HIDE_RUN) best = best && best[1] - best[0] >= last - first ? best : [first, last]; run = 0; first = null; }
        }
        if (run >= HIDE_RUN) best = best && best[1] - best[0] >= last - first ? best : [first, last];
        if (!best) continue;
        const words = text.node.text.length > 40 ? text.node.text.slice(0, 40) + "..." : text.node.text, over = wordsIn(cover.node);
        out.push(`the text ${JSON.stringify(words)}${clip.name ? ` (scene ${clip.name})` : ""} is hidden from ${+best[0].toFixed(2)} to ${+(best[1] + HIDE_STEP).toFixed(2)} s `
          + `under ${over ? `the box of ${JSON.stringify(over)}` : "a solid box"} drawn over it: move one of them (or let a card's layout place them: k.card, k.item), or draw the text after it`);
        break;
      }
      if (out.length >= 8) return out;
    }
  }
  return out;
}

/** Every node of a scene whose own motion ends after the node does, in words: what it is, when it starts in
 *  the scene, how long what it does takes and how long it has. A node lives from its `at` to the end of the
 *  box it is in (or for its own `duration`). */
function lateNodes(root, options = {}) {
  const out = [], s = (n) => `${+n.toFixed(2)} s`;
  const label = (node) => {
    const find = (n) => !n || typeof n !== "object" ? null : typeof n.text === "string" && n.text.trim() ? n.text : (n.children || []).map(find).find(Boolean);
    const text = find(node);
    return text ? `"${text.length > 30 ? text.slice(0, 30) + "..." : text}"` : `a ${node.kind || "node"} at x ${Math.round(node.x || 0)}, y ${Math.round(node.y || 0)}`;
  };
  const visit = (node, start, life) => {
    if (!node || typeof node !== "object") return;
    const needs = [];
    const m = node.motion || {};
    if (typeof m.duration === "number") needs.push((m.at || 0) + m.duration);
    for (const part of [m.enter, m.exit, node.reveal]) if (part && typeof part.duration === "number") needs.push((part.at || 0) + part.duration);
    for (const a of node.animate || []) needs.push(a.keyframes ? Math.max(0, ...a.keyframes.map((k) => k.at || 0)) : (a.at || 0) + (a.duration || 0));
    const need = Math.max(0, ...needs);
    if (life <= 0) out.push(`${label(node)} starts at ${s(start)}, when the box it is in has ended`);
    else if (need > life + 1e-6) out.push(`${label(node)} starts at ${s(start)} and what it does takes ${s(need)}, but it has ${s(life)}: start it ${s(need - life)} earlier or give the scene that much more`);
    for (const child of node.children || []) {
      const at = child.at || 0, rest = life - at;
      visit(child, start + at, typeof child.duration === "number" ? Math.min(child.duration, rest) : rest);
    }
  };
  if (typeof options.dur === "number") visit(root, 0, options.dur);
  return [...new Set(out)];
}

// Slips of keyframes whose meaning is plain, mended before the engine sees them, as a design tool does when a key is
// dragged onto another: one key is a value held; a key at the time of the key before it is a jump, put a millisecond
// after; what plays after a node has ended never shows and is cut where the node ends; a node that starts after its
// box ended is never seen and is left out; two tracks of one property (other than the stacking offsetX, offsetY and
// scale) that do not overlap are one chain, held between them. The engine refused each of these on its own, and a
// trial agent spent a third of its time on them. What is mended is said once, as a note to the agent
// that needs no edit. A slip whose meaning is not plain (keys out of order, tracks that overlap) is the engine's.
// Mended too since a trial on a motion reel, where five of eight refusals were these: a node that lasts
// past the box it is in ends where the box ends; an entrance, an exit, a reveal or a text's motion longer than its node
// lives by a little is played in the time it has; a key's curve named "overshoot" (the kit's own word for its pop, which the engine
// takes in a motion but not in a key) is that curve's numbers, and an easing written in camel case is the engine's name.
const STEP = 0.001, STACKING = new Set(["offsetX", "offsetY", "scale"]);
const MOTION_ROOM = 0.6, OVERSHOOT = [0.34, 1.56, 0.64, 1], NAMED = { easeIn: "ease-in", easeOut: "ease-out", easeInOut: "ease-in-out", overshoot: OVERSHOOT, back: OVERSHOOT, backOut: OVERSHOOT, "back-out": OVERSHOOT };
/** A key's or a track's easing the engine takes: the kit's and the camel-case names said in the engine's words. */
function easingOf(e, said) {
  const name = e && typeof e === "object" && !Array.isArray(e) ? (e.kind === "overshoot" ? "overshoot" : null) : typeof e === "string" ? e : null;
  if (name == null || !(name in NAMED)) return e;
  said.add(`the easing ${JSON.stringify(name)} is not one of the engine's: ${Array.isArray(NAMED[name]) ? `its curve, [${NAMED[name].join(", ")}]` : JSON.stringify(NAMED[name])}`);
  return NAMED[name];
}
const MENDED = [];

/** The value of a chain at `t` between two keys, straight: a colour holds the key before. */
function between(a, b, t) {
  if (typeof a.value !== "number" || typeof b.value !== "number" || b.at <= a.at) return a.value;
  return +(a.value + (b.value - a.value) * (t - a.at) / (b.at - a.at)).toFixed(4);
}

/** One animation as a chain of keys, or null when it is no chain the wrapper understands (a repeat, an effect). */
function chainOf(a) {
  if (!a || typeof a !== "object" || a.repeat || a.effectParam != null) return null;
  if (Array.isArray(a.keyframes)) return a.keyframes.map((k) => ({ ...k }));
  if (a.from === undefined || a.to === undefined) return null;
  const at = Number(a.at) || 0, dur = Number(a.duration);
  return Number.isFinite(dur) && dur > 0 ? [{ at, value: a.from }, { at: at + dur, value: a.to }] : null;
}

/** A node's animations with their plain slips mended for a node that lives `life` seconds; `said` collects what was. */
function mendedAnimations(list, life, said) {
  const out = [];
  for (const a of list) {
    let keys = chainOf(a);
    const easing = a.easing === undefined ? undefined : easingOf(a.easing, said);
    if (!keys || !keys.length || keys.some((k) => typeof k?.at !== "number")) { out.push(easing === a.easing ? a : { ...a, easing }); continue; }
    const { from: _f, to: _t, at: _a, duration: _d, keyframes: _k, ...rest } = a;
    let changed = easing !== a.easing;
    if (changed) rest.easing = easing;
    for (const k of keys) if (k.easing !== undefined) { const e = easingOf(k.easing, said); if (e !== k.easing) { k.easing = e; changed = true; } }
    if (keys.length === 1) {
      const k = keys[0], later = k.at + STEP <= life + 1e-9;
      keys = later ? [k, { at: k.at + STEP, value: k.value }] : [{ at: Math.max(0, k.at - STEP), value: k.value }, k];
      said.add(`${a.property} had one keyframe: its value is held`);
      changed = true;
    }
    for (let i = 1; i < keys.length; i++) if (Math.abs(keys[i].at - keys[i - 1].at) < 1e-6 || (keys[i].at < keys[i - 1].at && keys[i - 1].at - keys[i].at < STEP)) {
      keys[i].at = +(keys[i - 1].at + STEP).toFixed(4);
      said.add(`${a.property} had two keyframes at one time: the second is a jump a millisecond later`);
      changed = true;
    }
    if (Number.isFinite(life) && keys[keys.length - 1].at > life + 1e-6) {
      if (keys[0].at >= life - 1e-6) {
        said.add(`${a.property} began when its node had ended: left out`);
        continue;
      }
      const cut = keys.findIndex((k) => k.at > life + 1e-6);
      keys = [...keys.slice(0, cut), { at: life, value: between(keys[cut - 1], keys[cut], life) }].filter((k, i, all) => i === 0 || k.at > all[i - 1].at + 1e-9);
      if (keys.length === 1) keys.push({ at: life, value: keys[0].value }), keys[0].at = Math.max(0, life - STEP);
      said.add(`${a.property} ran past the end of its node: cut where the node ends`);
      changed = true;
    }
    out.push(changed ? { ...rest, keyframes: keys } : a);
  }
  // Two tracks of one property that fight: one chain when they follow each other, held in between.
  const merged = [];
  for (const a of out) {
    const twin = !STACKING.has(a.property) && a.effectParam == null && merged.find((b) => b.property === a.property && b.effectParam == null);
    const mine = twin && chainOf(a), theirs = twin && chainOf(twin);
    if (!mine || !theirs) { merged.push(a); continue; }
    const [first, second] = theirs[0].at <= mine[0].at ? [theirs, mine] : [mine, theirs];
    if (first[first.length - 1].at >= second[0].at - 1e-6) { merged.push(a); continue; }
    first[first.length - 1] = { ...first[first.length - 1], easing: "hold" };
    const { from: _f, to: _t, at: _a, duration: _d, keyframes: _k, ...rest } = twin;
    merged[merged.indexOf(twin)] = { ...rest, easing: twin.easing ?? a.easing, keyframes: [...first, ...second] };
    said.add(`${a.property} had two tracks one after the other: one chain`);
  }
  return merged;
}

/** A scene's nodes with the plain slips of their keyframes mended: the same objects where nothing was, copies where
 *  something was (a node the film uses twice is mended for each place it stands in). */
function mended(root, options = {}) {
  const said = new Set();
  const visit = (node, life) => {
    if (!node || typeof node !== "object" || Array.isArray(node)) return node;
    let copy = node;
    if (Array.isArray(node.animate) && node.animate.length) {
      const animate = mendedAnimations(node.animate, life, said);
      if (animate.length !== node.animate.length || animate.some((a, i) => a !== node.animate[i])) copy = { ...copy, animate };
    }
    // An entrance, an exit, a reveal or a text's motion a little longer than the node lives (it has at least MOTION_ROOM
    // of its length), played in the time it has. One with far less room is a word that would flash before its cut: that
    // is no slip but a timing to change, and stays refused with every such node named (lateNodes).
    const name = () => (wordsIn(node) ? JSON.stringify(wordsIn(node)) : `a ${node.kind || "node"}`);
    const fit = (part) => {
      if (!part || typeof part !== "object" || typeof part.duration !== "number" || !Number.isFinite(life)) return part;
      const room = +(life - (Number(part.at) || 0)).toFixed(4);
      if (part.duration <= room + 1e-6 || room < MOTION_ROOM * part.duration) return part;
      return { ...part, duration: room };
    };
    const motion = node.motion && typeof node.motion === "object" ? node.motion : null;
    if (motion) {
      const own = fit(motion), enter = fit(motion.enter), exit = fit(motion.exit);
      if (own !== motion || enter !== motion.enter || exit !== motion.exit) {
        copy = { ...copy, motion: { ...own, ...(motion.enter ? { enter } : {}), ...(motion.exit ? { exit } : {}) } };
        said.add(`${name()} moved for longer than it lives: its motion is played in the time it has`);
      }
    }
    if (node.reveal && typeof node.reveal === "object") {
      const reveal = fit(node.reveal);
      if (reveal !== node.reveal) { copy = { ...copy, reveal }; said.add(`${name()} was revealed for longer than it lives: in the time it has`); }
    }
    if (Array.isArray(node.children) && node.children.length) {
      const children = [];
      for (const child of node.children) {
        if (!child || typeof child !== "object") { children.push(child); continue; }
        const at = Number(child.at) || 0, rest = life - at;
        const called = wordsIn(child) ? JSON.stringify(wordsIn(child)) : `a ${child.kind || "node"}`;
        if (Number.isFinite(life) && rest <= 1e-6 && at > 0) { said.add(`${called} started when its box had ended: left out`); continue; }
        if (Number.isFinite(life) && typeof child.duration === "number" && child.duration > rest + 1e-6) {
          said.add(`${called} lasted past the end of the box it is in: it ends where the box ends`);
          children.push(visit({ ...child, duration: +rest.toFixed(4) }, rest));
          continue;
        }
        children.push(visit(child, typeof child.duration === "number" ? Math.min(child.duration, rest) : rest));
      }
      if (children.length !== node.children.length || children.some((c, i) => c !== node.children[i])) copy = { ...copy, children };
    }
    return copy;
  };
  const life = typeof options.dur === "number" ? options.dur : Infinity;
  const out = Array.isArray(root) ? root.map((n) => visit(n, typeof n?.duration === "number" ? Math.min(n.duration, life - (Number(n.at) || 0)) : life - (Number(n?.at) || 0))) : visit(root, life);
  if (said.size) MENDED.push({ scene: String(options?.name || ""), what: [...said].slice(0, 8) });
  return out;
}

const ADDED = new Map();
const SAID = [];   // the lines a build prints for the worker about its scenes, printed once for the last build  // a file's handle id → the path film.js added it by: "media/<asset>/original.mp4" says which upload

/** Every video of a scene that runs out before its node does: a video plays once from its `trimStart`, and the
 *  engine finds a node it has no frame for only when it draws that frame, in a hashed file name. Said when
 *  the film is built instead, by the path film.js added it by (a generated clip of 5 s in a scene of 6 s). */
function shortVideos(root, options = {}) {
  const out = [], s = (n) => `${+n.toFixed(2)} s`;
  const visit = (node, start, life) => {
    if (!node || typeof node !== "object") return;
    const file = node.kind === "media" ? node.file : null;
    if (file && file.width != null && Number(file.duration) > 0 && life > 0) {
      const from = Number(node.trimStart) || 0, have = Number(file.duration) - from;
      if (life > have + 1e-3) {
        out.push(`the video "${ADDED.get(file.id) || file.name}" is ${s(Number(file.duration))}` + (from ? ` and plays from ${s(from)} of its own` : "") +
          `, but it stands in the film from ${s(start)} for ${s(life)}: a video plays once and never holds its last frame, ` +
          `so give it a box (or a scene) of at most ${s(Math.max(0, have))}, or make the clip longer`);
      }
    }
    for (const child of node.children || []) {
      const at = child.at || 0, rest = life - at;
      visit(child, start + at, typeof child.duration === "number" ? Math.min(child.duration, rest) : rest);
    }
  };
  if (typeof options.dur === "number") visit(root, 0, options.dur);
  return [...new Set(out)];
}

// Presses, pointer clicks and drags, where the engine laid them out: a node the kit named `mf-press:<id>`,
// `mf-cursor:<id>` or `mf-drag:<id>` (globalThis.__pureMotionPointer holds what each is), its box from the compiled
// document (Yoga's positions included), its times from the frames' own clocks. Every press has a click in its box
// within a tenth of a second; every drag a pointer drag from where it starts to where it ends.
function pointerProblems(doc) {
  const reg = globalThis.__pureMotionPointer;
  if (!reg || !reg.size) return [];
  const out = [], r = (v) => Math.round(v * 100) / 100;
  for (const scene of doc.scenes || []) for (const track of scene.tracks || []) for (const clip of track.clips || []) {
    if (clip.kind === "audio") continue;
    const presses = [], clicks = [], drags = [], pulls = [];
    const visit = (node, ox, oy, t0, root = false) => {
      if (!node || typeof node !== "object") return;
      const t = node.transform || {}, size = node.size || {};
      const left = ox + (t.x || 0) - (t.anchorX || 0) * (size.width || 0), top = oy + (t.y || 0) - (t.anchorY || 0) * (size.height || 0);
      const at = root ? 0 : t0 + ((node.timeRange || {}).start || 0);
      const m = /^mf-(press|cursor|drag):(\d+)$/.exec(node.name || "");
      const info = m && reg.get(Number(m[2]));
      if (info && m[1] === "press") presses.push({ t: at + info.t, x: left, y: top, w: size.width || 0, h: size.height || 0, label: info.label });
      if (info && m[1] === "cursor") {
        for (const c of info.clicks || []) clicks.push({ t: at + c.at, x: left + c.x, y: top + c.y });
        for (const d of info.drags || []) pulls.push({ t: at + d.at, until: at + d.until, x: left + d.x, y: top + d.y, x2: left + d.x2, y2: top + d.y2 });
      }
      if (info && m[1] === "drag") {
        const cx = left + (size.width || 0) / 2, cy = top + (size.height || 0) / 2;
        drags.push({ t: at + info.t, until: at + info.until, x: cx, y: cy, x2: cx + info.dx, y2: cy, w: size.width || 0, label: info.label });
      }
      for (const child of node.children || []) visit(child, left, top, at);
    };
    visit({ ...clip, animations: [] }, 0, 0, 0, true);
    const where = clip.name ? ` in the scene "${clip.name}"` : "";
    for (const p of presses) {
      if (clicks.some((c) => Math.abs(c.t - p.t) <= 0.1 && c.x >= p.x - 8 && c.x <= p.x + p.w + 8 && c.y >= p.y - 8 && c.y <= p.y + p.h + 8)) continue;
      out.push(`"${p.label}" is pressed at ${r(p.t)} s${where} and no pointer clicks it there: keep the button in a const and add { click: <it> } to the `
        + `scene's k.cursor (the kit aims at it, at its press), or { at: ${r(p.t)}, click: { x: ${Math.round(p.x)}, y: ${Math.round(p.y)}, `
        + `w: ${Math.round(p.w)}, h: ${Math.round(p.h)} } } (its box where the layout put it)`);
    }
    for (const d of drags) {
      const near = (a, b, c, e, room) => Math.hypot(a - c, b - e) <= room;
      if (pulls.some((q) => Math.abs(q.t - d.t) <= 0.12 && Math.abs(q.until - d.until) <= 0.12 && near(q.x, q.y, d.x, d.y, d.w + 8) && near(q.x2, q.y2, d.x2, d.y2, d.w + 12))) continue;
      out.push(`${d.label} is dragged from ${r(d.t)} to ${r(d.until)} s${where} and no pointer drags it: keep the slider in a const and add { drag: <it> } to the `
        + `scene's k.cursor, or { at: ${r(d.t)}, drag: [${Math.round(d.x)}, ${Math.round(d.y)}], to: [${Math.round(d.x2)}, ${Math.round(d.y2)}], until: ${r(d.until)} }`);
    }
  }
  return out;
}

// Text that leaves its card, a box (a pill, a tooltip) that runs out of the card it stands in, and two texts of one card
// laid over each other, whatever boxes each stands in inside it: a layout that is broken, not a choice. A box may hang
// over its card's edge by BOX_OVER (a badge on a corner); a tooltip half out of its card may not.
const BOX_OVER = 16;
// A card (at least ROOM_MIN) whose emptiness at its top or bottom is more than ROOM_GAP px and ROOM_TIMES times the other's
// is a box drawn larger than what is in it (a chart card with a band of nothing under its days).
const ROOM_MIN = [200, 120], ROOM_GAP = 48, ROOM_TIMES = 2.5;
function cardProblems(texts, boxes = [], rooms = new Map(), deep = false, plates = [], seen = new Map()) {
  const out = [];
  for (const r of rooms.values()) {
    const [x0, y0, x1, y1] = r.box, w = x1 - x0, h = y1 - y0;
    if (!r.union || r.unknown || w < ROOM_MIN[0] || h < ROOM_MIN[1]) continue;
    const gap = { top: r.union[1] - y0, bottom: y1 - r.union[3], left: r.union[0] - x0, right: x1 - r.union[2] };
    // Up and down only: a card of lines set from its left is empty at its right by design.
    for (const [side, other] of [["bottom", "top"], ["top", "bottom"]]) {
      if (gap[side] <= Math.max(ROOM_GAP, ROOM_TIMES * Math.max(gap[other], 8))) continue;
      const by = Math.round(gap[side] - Math.max(gap[other], 0));
      out.push(`the card ${r.what ? `of ${JSON.stringify(r.what)}` : `at x ${x0}, y ${y0}`}${r.scene ? ` (scene ${r.scene})` : ""} is ${Math.round(gap[side])} px empty at its ${side} and ${Math.round(gap[other])} px at its ${other}: `
        + `let it hug what is in it (k.card with no h), or make it ${by} px shorter`);
      break;
    }
  }
  for (const b of boxes) {
    if (b.by > BOX_OVER) out.push(`the box ${b.what ? JSON.stringify(b.what) : "with no words"}${b.scene ? ` (scene ${b.scene})` : ""} runs ${b.by} px out of the card it stands in, at its ${b.side}: put it inside the card (in its layout: k.card, k.item), or out of the card altogether`);
  }
  for (const t of texts) {
    if (t.spills && t.spills.by > 4) out.push(`the text ${JSON.stringify(t.text)}${t.scene ? ` (scene ${t.scene})` : ""} runs ${t.spills.by} px out of the box it stands in, at its ${t.spills.side}: let the box hug it (k.card, k.pill, k.status), make the text smaller or shorter, or break its line`);
  }
  const placed = texts.filter((t) => t.card && "left" in t);
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
    const a = placed[i], b = placed[j];
    // One text drawn twice where it stands (a move's plain and blurred copies) is a copy, not two texts on each other.
    if (a.scene !== b.scene || a.text === b.text || (deep ? !a.cards.some((c) => b.cards.includes(c)) : a.card.join() !== b.card.join()) || !together(seen, a.node, b.node)) continue;
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w > 2 && h > 2 && w * h > 0.15 * Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)))
      out.push(`the texts ${JSON.stringify(a.text)} and ${JSON.stringify(b.text)}${a.scene ? ` (scene ${a.scene})` : ""} lie on each other in one card: lay the card out with k.card and k.item, or move one`);
  }
  // A text of a card lying on a box of the same card it does not stand in (a label under a slider on the button below).
  for (const t of placed) for (const b of plates) {
    if (t.scene !== b.scene || t.cards.includes(b.key) || !b.within.some((c) => t.cards.includes(c)) || !together(seen, t.node, b.node)) continue;
    const w = Math.min(t.right, b.right) - Math.max(t.left, b.left), h = Math.min(t.bottom, b.bottom) - Math.max(t.top, b.top);
    if (w > 2 && h > 2 && w * h > 0.15 * (t.right - t.left) * (t.bottom - t.top))
      out.push(`the text ${JSON.stringify(t.text)}${t.scene ? ` (scene ${t.scene})` : ""} lies on the box ${b.what ? JSON.stringify(b.what) : "beside it"} in one card: lay the card out with k.card and k.item, or move one`);
  }
  return out;
}

// The film's moments, for its score: every scene where it begins, and every piece the template's kit noted
// (globalThis.__pureMotionCues: what it is, when it starts and lands, local to the piece) at its time in the
// film. Collected as the scenes are composed, printed with the film's facts.
const MOMENTS = [];
function noteMoments(root, options = {}) {
  const cues = globalThis.__pureMotionCues, scene = String(options?.name || ""), start = Number(options?.at) || 0;
  MOMENTS.push({ kind: "scene", t: +start.toFixed(3), lands: +start.toFixed(3), label: scene || null, scene, dur: Number(options?.dur) || null });
  if (!cues) return;
  // A node reached twice at one time (a move that draws its picture twice, a plain and a blurred copy over the
  // same children) is one moment, not two.
  const seen = new WeakMap();
  const visit = (node, at) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach((n) => visit(n, at));
    const here = at + (Number(node.at) || 0), times = seen.get(node) || new Set(), key = here.toFixed(4);
    if (times.has(key)) return;
    seen.set(node, times.add(key));
    for (const c of cues.get(node) || []) {
      const { kind, label, at: from, lands, ...more } = c;
      MOMENTS.push({ kind, t: +(here + from).toFixed(3), lands: +(here + lands).toFixed(3), label: label ? String(label).slice(0, 80) : null, scene, ...more });
    }
    for (const child of node.children || []) visit(child, here);
  };
  visit(root, start);
}

// The engine takes no SVG, and a logo is nearly always one: an SVG is drawn into a PNG here, 2048 px on its
// long side, beside the compiled project, and that picture is what the film gets. Nobody has to ask the
// user for another file or draw a logo from shapes.
const SVG_LONG_SIDE = 2048;
async function rasterized(file) {
  const { createCanvas, loadImage } = await import(path.join(process.env.PURE_MOTION_ENGINE, "node_modules/@napi-rs/canvas/index.js"));
  const data = fs.readFileSync(file);
  const image = await loadImage(data);
  if (!image.width || !image.height) throw new Error(`${path.basename(file)}: this SVG has no size to draw it by: give it a viewBox`);
  const scale = SVG_LONG_SIDE / Math.max(image.width, image.height);
  const width = Math.max(1, Math.round(image.width * scale)), height = Math.max(1, Math.round(image.height * scale));
  // An SVG picture is drawn again at the size it is given, so it stays sharp.
  image.width = width;
  image.height = height;
  const canvas = createCanvas(width, height);
  canvas.getContext("2d").drawImage(image, 0, 0, width, height);
  const folder = path.join(path.dirname(process.env.PURE_MOTION_PROJECT), "svg");
  fs.mkdirSync(folder, { recursive: true });
  const out = path.join(folder, `${path.basename(file, path.extname(file))}-${crypto.createHash("sha1").update(data).digest("hex").slice(0, 10)}.png`);
  fs.writeFileSync(out, canvas.toBuffer("image/png"));
  return out;
}

// FLIP, as Framer Motion's layout animations and GSAP's Flip do it in a browser: a turn from one card to another (k.turn)
// needs both cards' sizes, and a pointer aimed at a button (k.cursor { click: node }) needs where the button is, which
// only the engine's auto layout knows. A kit that asked for them (`__pureMotionMeasure`) has the film built once to
// measure every node it named `mf-<kind>:<id>` (its box in its scene, where Yoga laid it out), and once more with those
// boxes in `__pureMotionBoxes`, into the same project, whose timeline the second build replaces. The agent writes
// k.turn(cardA, cardB) and { click: button }, never a card's size or a button's place. A place
// that hangs on a measured size (k.morph centres its cards) moves what is in it in the second build: a third measures it.
function namedBoxes(doc) {
  const out = new Map();
  for (const scene of doc.scenes || []) for (const track of scene.tracks || []) for (const clip of track.clips || []) {
    if (clip.kind === "audio") continue;
    // `at`: when the node starts in its scene, by the frames' own clocks.
    const visit = (node, ox, oy, t0, root = false) => {
      if (!node || typeof node !== "object") return;
      const t = node.transform || {}, size = node.size || {};
      const left = ox + (t.x || 0) - (t.anchorX || 0) * (size.width || 0), top = oy + (t.y || 0) - (t.anchorY || 0) * (size.height || 0);
      const at = root ? 0 : t0 + ((node.timeRange || {}).start || 0);
      if (/^mf-[a-z]+:\d+$/.test(node.name || "") && !out.has(node.name))
        out.set(node.name, { x: Math.round(left), y: Math.round(top), w: Math.round(size.width || 0), h: Math.round(size.height || 0), at: +at.toFixed(3) });
      for (const child of node.children || []) visit(child, left, top, at);
    };
    visit({ ...clip, animations: [] }, 0, 0, 0, true);
  }
  return out;
}

/** What one build of the film leaves behind, cleared before the next. */
function forget() {
  SAID.length = 0;
  MENDED.length = 0;
  MOMENTS.length = 0;
  ADDED.clear();
  globalThis.__pureMotionPointer?.clear();
  globalThis.__pureMotionMeasure = false;
}

export default async (ctx) => {
  globalThis.__pureMotionBoxes = new Map();
  forget();
  try {
    let p = await build(ctx);
    if (globalThis.__pureMotionMeasure) {
      globalThis.__pureMotionBoxes = namedBoxes(await p.read());
      forget();
      p = await build(ctx);
      // A place that hangs on a size (a k.morph card stood in the middle of the frame by its measured size) moves what
      // stands in it between the two builds: measured once more, a pointer aims where the button now is.
      const again = namedBoxes(await p.read());
      if ([...again].some(([name, box]) => JSON.stringify(box) !== JSON.stringify(globalThis.__pureMotionBoxes.get(name)))) {
        globalThis.__pureMotionBoxes = again;
        forget();
        p = await build(ctx);
      }
    }
    await finish(p);
  } finally {
    // What the last build said of its scenes (LATE, SHORT), once, whether or not the film was built.
    for (const line of SAID) console.log(line);
  }
};

/** The film built once: the film script run against the project, the script's own render calls doing nothing. */
async function build(ctx) {
  const made = [];
  const project = async (options = {}) => {
    if (made.length) throw new Error("film.js creates one project: call project({...}) once");
    const p = await ctx.project({ ...options, dir: process.env.PURE_MOTION_PROJECT });
    made.push(p);
    return new Proxy(p, {
      get(target, key) {
        if (key === "frame" || key === "render") return async () => ({});
        // files are named from source/: "assets/logo.png", "media/photo.jpg" (the uploads)
        if (key === "add") return async (file) => {
          const found = path.resolve(process.cwd(), String(file));
          const handle = await target.add(/\.svg$/i.test(found) ? await rasterized(found) : found);
          if (handle?.id) ADDED.set(handle.id, String(file));
          return handle;
        };
        // The engine names one node that does not fit its life and stops: a scene with four of them was four
        // builds. Every such node of a scene is told to the worker as the scene is composed (the engine checks
        // later, when it compiles), and the worker says them all when the engine refuses the film.
        // A sound shorter than the time it is placed for is refused by the engine, and the film then builds no
        // more: a film made longer than its score could not be built until the score was made again, and the
        // score is made from the built film's moments. Placed for as long as it lasts instead, and said.
        if (key === "cut") return (handle, options = {}) => {
          const from = Number(options?.from) || 0, have = Number(handle?.duration) - from;
          if (handle && handle.width == null && Number.isFinite(have) && have > 0 && Number(options?.dur) > have + 1e-3) {
            SAID.push("SHORT " + JSON.stringify({ name: handle.name, have: +have.toFixed(3), asked: +Number(options.dur).toFixed(3) }));
            return target.cut(handle, { ...options, dur: +have.toFixed(3) });
          }
          return target.cut(handle, options);
        };
        if (key === "compose") return (node, options = {}) => {
          noteMoments(node, options);
          node = mended(node, options);
          const late = lateNodes(node, options);
          if (late.length) SAID.push("LATE " + JSON.stringify({ scene: String(options?.name || ""), things: late.slice(0, 12) }));
          const short = shortVideos(node, options);
          if (short.length) throw new Error((options?.name ? `in the scene "${options.name}": ` : "") + short.slice(0, 4).join("; "));
          return target.compose(node, options);
        };
        const value = target[key];
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  };
  if (typeof film !== "function") throw new Error("film.js must `export default async ({ project, frame, text, ... }) => { ... }`");
  await film({ ...ctx, project });
  if (!made.length) throw new Error("film.js made no project: start with `const p = await project({ size: \"1920x1080\", fps: 30 })`");
  return made[0];
}

/** The built film checked and reported: its facts on one line, then the frames the worker asked for. */
async function finish(p) {
  const doc = await p.read();
  const problems = textProblems(doc);
  if (problems.length) throw new Error(problems.slice(0, 4).join("; ") + (problems.length > 4 ? `; and ${problems.length - 4} more texts` : ""));
  // A kit that asks for it (Pure Motion's since 0.5.0) has its interfaces held as laid out: a press with no pointer on
  // it, text out of its card, and two texts of one card on each other are refused. Level 2 (since 0.6.0) holds more: a
  // box out of its card, texts of one card on each other whatever boxes they stand in, a card empty at its foot, and
  // what the auto layout placed. Level 3 (since 0.7.0) holds a text hidden under a solid box drawn over
  // it too. Older projects keep their kit and the older level, as before.
  const level = globalThis.__pureMotionStrict === true ? 1 : Number(globalThis.__pureMotionStrict) || 0, deep = level >= 2;
  if (level) {
    const boxes = [], rooms = new Map(), plates = [];
    const held = [...pointerProblems(doc), ...cardProblems(textsOf(doc, boxes, rooms, deep, plates), deep ? boxes : [], deep ? rooms : new Map(), deep, deep ? plates : [], showings(doc)),
      ...(level >= 3 ? hiddenTexts(doc) : [])];
    if (held.length) throw new Error(held.slice(0, 5).join("; ") + (held.length > 5 ? `; and ${held.length - 5} more` : ""));
  }
  const scene = (doc.scenes || [])[0] || {};
  const assets = (doc.assets || []).map((a) => ({ kind: a.kind, name: a.name }));
  console.log("HARNESS " + JSON.stringify({
    duration: p.duration(), width: scene.width, height: scene.height, fps: scene.fps, audio: heard(doc), assets, scenes: scenesOf(doc),
    texts: textsOf(doc, [], new Map(), deep), moments: MOMENTS.sort((a, b) => a.t - b.t || (a.kind === "scene" ? -1 : 1)).slice(0, 2000),
    grid: globalThis.__pureMotionGrid || null, mended: MENDED.slice(0, 20),
  }));
  for (const [i, at] of JSON.parse(process.env.PURE_MOTION_FRAMES || "[]").entries()) {
    const report = await p.frame(at, `renders/frame-${String(i).padStart(3, "0")}.png`);
    console.log("FRAME " + JSON.stringify({ at, out: report.out, diagnostics: report.diagnostics }));
  }
}
