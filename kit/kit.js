// The kit of Pure Motion: ready pieces for a film script, so a film is composed and not hand-built.
// Every helper returns a node for p.compose(); times are seconds, local to the scene the node stands in.
//
//   const k = kit(ctx, { font, weight, ink, accent });     ctx = the argument of the film script
//
// Never edit this file in a project: write the film in film.js.

import fs from "node:fs";
import { plan as cursorPlan, POINTERS, caretKeys } from "./kits/cursor/cursor.mjs";

// The film's moments for its score: every piece the kit and the moves make is noted here with what it is and
// when it starts and lands, local to the piece. The worker reads them from the composed film and hands them to
// source/music.py (lib/cues.py), so no time of the film is written twice.
const CUES = (globalThis.__pureMotionCues ??= new WeakMap());
// A button pressed on screen, and where a pointer clicks: held to each other by k.scene, so no press happens without a click.
const CARETS = new WeakSet();
// The cards of k.card and the pills of k.pill and k.status, by their node: their name (`mf-card:<id>`), place and
// ground, for k.morph and k.turn.
const CARDS = new WeakMap();
// The sliders of k.slider, by their node: their knob's name and its drag, so a pointer can be told { drag: slider }.
const SLIDERS = new WeakMap();
/** A node's box in its scene where the engine laid it out, by its name, from the wrapper's first build (FLIP, film.mjs);
 *  null until it has been measured, and the wrapper then builds the film again. */
const measured = (name) => {
  const got = (globalThis.__pureMotionBoxes || new Map()).get(name);
  if (!got) globalThis.__pureMotionMeasure = true;
  return got || null;
};
// What a press, a pointer's clicks and drags, and a dragged knob are, by the name the kit gives their node
// (`mf-press:<id>`, `mf-cursor:<id>`, `mf-drag:<id>`): the wrapper finds them in the laid-out film and holds them to
// each other, wherever the engine's auto layout put them (runner/film.mjs).
const POINTER = (globalThis.__pureMotionPointer ??= new Map());
const mark = (kind, info) => { const id = POINTER.size + 1; POINTER.set(id, info); return `mf-${kind}:${id}`; };
globalThis.__pureMotionStrict = true;   // this kit's films are held as laid out (film.mjs `finish`)

/** The layout norms (design/norms.json of the harness; tests/test_design.py keeps these equal): the film's own sizes by the
 *  part a text plays, and an interface's, for text inside a card that stands for an app's screen, at a short side of 1080. */
export const NORMS = { base: 1080, tall: { over: 1.2, scale: 1.1 }, type: { label: 36, body: 52, lead: 72, title: 102, big: 144 },
  interface: { label: 22, body: 30, title: 42 } };
/** Text roles: the size from the norms, a weight, and muted colour for what only labels. `ui-` roles are an interface's. */
const ROLES = { big: { part: "big", weight: 800 }, title: { part: "title", weight: 700 }, lead: { part: "lead", weight: 600 },
  body: { part: "body", weight: 500 }, label: { part: "label", weight: 500, muted: true },
  "ui-title": { part: "title", ui: true, weight: 600 }, "ui-body": { part: "body", ui: true, weight: 400 },
  "ui-label": { part: "label", ui: true, weight: 500, muted: true } };
/** Note the moment of `node`: kind, label, `at` and `lands` in seconds from the node's own start. A piece made
 *  of another (a pill is a pop) says what it is in place of what it is made of. */
export function cue(node, kind, label, at = 0, lands = at, more = {}) {
  if (node && typeof node === "object") CUES.set(node, [{ kind, label, at, lands, ...more }]);
  return node;
}
const said = (n) => !n || typeof n !== "object" ? null : typeof n.text === "string" && n.text.trim() ? n.text : (n.children || []).map(said).find(Boolean) || null;

// A text is drawn in one script: the engine takes Latin for granted and refuses another script's letters.
// So the kit reads what a line is written in. Digits, marks and spaces belong to the letters beside them.
const SCRIPTS = [["Latn", "Latin"], ["Cyrl", "Cyrillic"], ["Arab", "Arabic"], ["Grek", "Greek"], ["Hebr", "Hebrew"], ["Thai", "Thai"],
  ["Deva", "Devanagari"], ["Hang", "Hangul"], ["Hira", "Hiragana"], ["Kana", "Katakana"], ["Hani", "Han"]]
  .map(([tag, name]) => [tag, new RegExp(`\\p{Script=${name}}`, "u")]);
const RTL = new Set(["Arab", "Hebr"]);
const scriptOf = (ch) => (SCRIPTS.find(([, re]) => re.test(ch)) || [null])[0];

/** The engine's ready looks (k.grade, k.picture's `look`). */
const LOOK_DEFAULTS = { vignette: { strength: 0.3 }, halftone: { tone: 1 } };   // quiet over text; print dots, not a wash
const LOOKS = ["grain", "vignette", "aberration", "bloom", "light-leak", "crt", "halftone", "glitch", "dot-matrix", "glow"];

/** A line cut where its script changes: [{ text, script }], in the order it is written. One piece for a line in one script. */
export function runs(line) {
  const out = [];
  for (const ch of String(line)) {
    const script = scriptOf(ch), last = out[out.length - 1];
    if (!last) out.push({ text: ch, script });
    else if (!script || !last.script || script === last.script) { last.text += ch; last.script = last.script || script; }
    else out.push({ text: ch, script });
  }
  for (const r of out) r.script = r.script || "Latn";
  return out;
}

/** What the font library wrote of the fonts in assets/fonts (which axes a file has, where its measured widths are), by file name. */
function library() {
  try { return new Map(JSON.parse(fs.readFileSync("assets/fonts/fonts.json", "utf8")).map((f) => [f.url.split("/").pop(), f])); } catch { return new Map(); }
}

/** How wide every character of a font file is, as a share of the size, by weight: (character, weight) => share, or null
 *  for a font the library did not measure. Between the two ends of a weight axis the width is taken on a straight line. */
function measure(known) {
  let tables;
  try {
    const { advances } = JSON.parse(fs.readFileSync("assets/fonts/" + known.metrics, "utf8"));
    tables = Object.entries(advances).map(([weight, runs]) => {
      const widths = new Map();
      for (const [first, list] of runs) list.forEach((w, i) => widths.set(first + i, w / 1000));
      return [Number(weight), widths];
    }).sort((a, b) => a[0] - b[0]);
  } catch { return null; }
  const [[lo, light], [hi, bold]] = [tables[0], tables[tables.length - 1]];
  return (ch, weight) => {
    const code = ch.codePointAt(0), a = light.get(code);
    if (a == null) return null;      // the font has no such character
    const b = bold.get(code) ?? a;
    return hi === lo ? a : a + (b - a) * Math.min(1, Math.max(0, (weight - lo) / (hi - lo)));
  };
}

/** `font`: a font file added with p.add: "assets/fonts/<family>/<family>-all-normal.woff2", the family's whole file, every
 *  script it has in it (`harness fonts add <family>` puts a family there and names its file). `weight` is the default
 *  weight, 200 to 900; a family whose weight is the file (no weight axis) is drawn in that file's weight.
 *  Text is written in any language as it is: the kit sets the script of every text and lays a line of two scripts
 *  (a Latin name in a Russian line) out of its pieces. `fallback`: font files added the same way, for a font that
 *  lacks the letters of the film's language (a display font with Latin only): every character the font has no glyph
 *  for is drawn by the first of them that has it, in one line with the rest. */
export function kit({ frame, text, rect, path, media, row, icon, adjustment }, base = {}) {
  const B = { font: null, weight: 700, ink: "#111111", accent: "#e9177d", ...base };
  B.muted = B.muted || fade(B.ink, 0.62);
  /** The size of a text role in this film's frame (kit(ctx, { frame: { w, h } })). */
  const size = (role) => {
    const r = ROLES[role];
    if (!r) throw new Error(`kit: no text role "${role}": ${Object.keys(ROLES).join(", ")}`);
    if (!B.frame || !B.frame.w || !B.frame.h) throw new Error("kit: a text sized by its role needs the frame: kit(ctx, { ..., frame: { w: W, h: H } })");
    const k = Math.min(B.frame.w, B.frame.h) / NORMS.base * (B.frame.h > B.frame.w * NORMS.tall.over ? NORMS.tall.scale : 1);
    return Math.round((r.ui ? NORMS.interface : NORMS.type)[r.part] * k);
  };
  /** A text's options with its role's size, weight and colour where they are not given. */
  const styled = (o) => {
    if (!o || !o.role) return o;
    const r = ROLES[o.role];
    if (!r) throw new Error(`kit: no text role "${o.role}": ${Object.keys(ROLES).join(", ")}`);
    return { ...o, size: o.size ?? size(o.role), weight: o.weight ?? r.weight, color: o.color ?? (r.muted ? B.muted : B.ink) };
  };
  if (!B.font || !B.font.id) throw new Error('kit: pass the font: kit(ctx, { font: await p.add("assets/fonts/manrope/manrope-all-normal.woff2") })');
  const known = library().get(B.font.name);
  const hasWeight = (f) => (f ? Boolean(f.axes ? f.axes.wght : String(f.weight).includes(" ")) : true);
  const weighted = hasWeight(known);
  const spare = B.fallback == null ? [] : Array.isArray(B.fallback) ? B.fallback : [B.fallback];
  if (spare.some((f) => !f || !f.id)) throw new Error('kit: `fallback` takes font files added with p.add: kit(ctx, { font, fallback: [await p.add("assets/fonts/manrope/manrope-all-normal.woff2")] })');
  // the weight is every font's that has a weight axis: a heavy display font takes its missing letters as heavy
  const anyWeighted = weighted || spare.some((f) => hasWeight(library().get(f.name)));
  const face = (weight, script = "Latn") => ({ typography: { fontAssetId: B.font.id, ...(anyWeighted ? { axes: { wght: weight } } : {}), ...(spare.length ? { fallback: spare.map((f) => f.id) } : {}),
    ...(script !== "Latn" ? { script } : {}), ...(RTL.has(script) ? { direction: "rtl" } : {}) } });

  // a character is as wide as the first font that has it draws it
  const widths = [known, ...spare.map((f) => library().get(f.name))].map((f) => (f ? measure(f) : null));
  const advance = widths.every(Boolean) ? (ch, weight) => { for (const w of widths) { const v = w(ch, weight); if (v != null) return v; } return 0.6; } : null;
  const TRACK = -0.04;
  /** How wide a line of text is at a size (and a weight, the kit's own by default): measured from the font's own widths
   *  with the kit's letter spacing; a guess for a font the library did not measure, and too wide for Arabic, whose letters
   *  join. For pills and for checking that a line fits. */
  const width = (content, size, weight = B.weight, track = TRACK) => {
    const chars = [...String(content)];
    if (!advance) return Math.round(chars.length * size * 0.54);
    return Math.ceil(chars.reduce((sum, ch) => sum + (advance(ch, weight) ?? 0.6), 0) * size + chars.length * size * track);
  };

  /** The largest size at which a line is no wider than `w` pixels, `max` at most: a headline as large as the
   *  frame lets it be, never a size guessed and tried. The widest line of a text with "\n" decides. Whole pixels. */
  const fit = (content, w, max = 400, weight = B.weight, track = TRACK) => {
    const at100 = Math.max(1, ...String(content).split("\n").map((line) => width(line, 100, weight, track)));
    let size = Math.max(1, Math.min(max, Math.floor(w * 100 / at100)));
    while (size > 1 && Math.max(...String(content).split("\n").map((line) => width(line, size, weight, track))) > w) size--;
    return size;
  };

  /** A line of two scripts broken into lines that fit a width, at its spaces: the engine wraps only a text of one script. */
  const wrap = (content, o, limit) => content.split("\n").flatMap((line) => {
    const out = [];
    for (const word of line.split(/\s+/u).filter(Boolean)) {
      const tried = out.length ? out[out.length - 1] + " " + word : null;
      if (tried != null && width(tried, o.size, o.weight || B.weight, o.track ?? TRACK) <= limit) out[out.length - 1] = tried; else out.push(word);
    }
    return out.length ? out : [""];
  }).join("\n");

  /** How many tokens of a text motion a piece holds, as the engine counts them. */
  const tokens = (piece, by) => by === "character" ? [...piece.replace(/\s/gu, "")].length : piece.trim() ? piece.trim().split(/\s+/u).length : 0;

  /** A line of text. o: x, y, w, size, weight, color, align, at, lines (2 for a wrapped text). */
  const T = (content, o) => {
    o = styled(o);
    if (!o.size) throw new Error(`kit: "${String(content).slice(0, 30)}" has no size: give it size, or a role (title, body, label, ui-title, ui-body, ui-label...)`);
    content = String(content);
    const look = (script) => ({ fontSize: o.size, lineHeight: 1.12, letterSpacing: o.size * (o.track ?? TRACK), color: o.color || B.ink, ...face(o.weight || B.weight, script) });
    // `hug`: as wide as its letters, for a text the engine's auto layout places (in k.card, k.item, k.pill).
    const measured = width(content, o.size, o.weight || B.weight, o.track ?? TRACK);
    const box = { x: o.x ?? 0, y: o.y ?? 0, width: o.w ?? (o.hug ? Math.ceil(measured * 1.02) + 2 : measured + o.size) };
    const life = o.at != null ? { at: o.at } : {};
    const mixed = content.split("\n").some((line) => runs(line).length > 1) || new Set(runs(content.replace(/\n/g, " ")).map((r) => r.script)).size > 1;
    // Arabic letters join, and a joined letter is narrower than the letter alone, which is what was measured:
    // a line with Arabic in it is not broken or refused by these widths.
    const sure = advance && !/\p{Script=Arabic}/u.test(content);
    if (mixed && sure && o.w != null) {
      content = wrap(content, o, o.w);
      const count = content.split("\n").length;
      if (count > (o.lines || 1)) throw new Error(`kit: "${content.replace(/\n/g, " ")}" takes ${count} lines of ${o.w} px at size ${o.size}, and it has ${o.lines || 1}: give it lines: ${count}, more width, a smaller size or fewer words`);
    }
    const lines = content.split("\n").map(runs);
    // A piece written against the line's direction would draw the space after it on its far side: the next piece takes it.
    for (const line of lines) line.forEach((r, i) => {
      const space = /\s+$/u.exec(r.text);
      if (space && line[i + 1] && RTL.has(r.script) !== RTL.has(line[0].script)) { r.text = r.text.slice(0, space.index); line[i + 1].text = space[0] + line[i + 1].text; }
    });
    if (lines.every((line) => line.length <= 1) && new Set(lines.flat().map((r) => r.script)).size <= 1)   // one script: the engine's own text, wrapped by it
      return text(content, { ...box, height: o.size * 1.3 * (o.lines || 1), ...look(lines.flat()[0]?.script), align: o.align || "left", ...life, ...(o.motion ? { motion: o.motion } : {}) });
    if (!sure && (o.lines || 1) > lines.length) throw new Error(`kit: "${content}" is written in two scripts (${[...new Set(lines.flat().map((r) => r.script))].join(" and ")}) and cannot be measured (Arabic, or a font the font library did not measure), so it is not wrapped for you: put "\\n" where each line ends`);
    // Two scripts: every piece is a text of its own script, laid in a measured row; a motion runs through the pieces as through one text.
    const m = o.motion, chained = m && m.duration != null && m.by !== "line";
    const total = chained ? lines.flat().reduce((n, r) => n + tokens(r.text, m.by), 0) : 0;
    const overlap = m?.overlap ?? 0.5, each = chained && total ? m.duration / (total - (total - 1) * overlap) : 0;
    let before = 0;
    const piece = (r) => {
      const n = chained ? tokens(r.text, m.by) : 0;
      const motion = !m ? {} : !chained || !n ? { motion: m } : { motion: { ...m, at: +((m.at || 0) + before * each * (1 - overlap)).toFixed(4), duration: +(each * (n - (n - 1) * overlap)).toFixed(4) } };
      before += n;
      return text(r.text, { height: o.size * 1.3, ...look(r.script), ...motion });
    };
    const justify = { left: "start", center: "center", right: "end" }[o.align || "left"];
    const rows = lines.map((line, i) => {
      const pieces = line.map(piece);
      return row({ x: 0, y: i * o.size * 1.12, width: box.width, height: o.size * 1.3, gap: 0, justify }, RTL.has(line[0]?.script) ? pieces.reverse() : pieces);
    });
    return frame({ ...box, height: o.size * 1.3 * lines.length, layout: "none", ...life }, rows);
  };

  /** A line whose words rise through a mask, one after another, from `at`. A text with "\n" is a line a mask,
   *  each line `o.stagger` seconds (0.12) after the one above it and `o.leading` (1.12) sizes below it. */
  const rise = (content, o) => (o = styled(o), cue(String(content).includes("\n")
    ? frame({ x: o.x ?? 0, y: o.y ?? 0, width: o.w ?? Math.max(...String(content).split("\n").map((line) => width(line, o.size, o.weight || B.weight, o.track ?? TRACK))) + o.size,
        height: o.size * (o.leading ?? 1.12) * (String(content).split("\n").length - 1) + o.size * 1.3, layout: "none", ...(o.at != null ? { at: o.at } : {}) },
      String(content).split("\n").map((line, i) => riseLine(line, { ...o, x: 0, y: i * o.size * (o.leading ?? 1.12), at: i * (o.stagger ?? 0.12) })))
    : riseLine(content, o), "rise", String(content).replace(/\n/g, " "), 0, (o.dur || 0.5) + (String(content).split("\n").length - 1) * (o.stagger ?? 0.12)));
  const riseLine = (content, o) => frame({ x: o.x ?? 0, y: o.y ?? 0, width: o.w ?? width(content, o.size, o.weight || B.weight, o.track ?? TRACK) + o.size, height: o.size * 1.3, layout: "none", clip: true, ...(o.at != null ? { at: o.at } : {}) },
    [T(content, { ...o, x: 0, y: 0, at: undefined, motion: { by: o.by || "word", from: { y: o.size * 1.3 }, duration: o.dur || 0.5, overlap: 0.6, easing: "house" } })]);

  /** Text typed letter by letter over `dur` seconds from `at` (a chat message, a search). o.lines for wrapped text. */
  /** Text typed letter by letter, with a caret: it blinks for `o.wait` seconds (0.05) before the first letter, stands
   *  behind the letters while they come over `o.dur`, and blinks `o.blink` seconds (1.06) after them. `caret: false` for none. */
  const type = (content, o) => {
    o = styled(o);
    const wait = o.wait ?? 0.05, dur = o.dur || 1.2, text = String(content);
    const words = T(text, { ...o, x: 0, y: 0, at: undefined, motion: { by: "character", from: { opacity: 0 }, at: wait, duration: dur, overlap: 0, easing: "linear" } });
    const lines = text.includes("\n") || (o.lines || 1) > 1;
    const w = o.w ?? width(text, o.size, o.weight || B.weight, o.track ?? TRACK) + o.size;
    const keys = caretKeys({ at: wait, dur, caret: { from: 0, until: wait + dur + (o.blink ?? 1.06) } });
    const node = frame({ x: o.x ?? 0, y: o.y ?? 0, width: w, height: o.size * 1.3 * (o.lines || 1), layout: "none", ...(o.at != null ? { at: o.at } : {}) },
      [words, ...(o.caret === false || lines ? [] : [caret(0, 0, o.size, o.color || B.ink, text, o.weight || B.weight, o.track ?? TRACK, wait, dur, keys)])]);
    return cue(node, "type", text, wait, wait + dur, { keys: [...text.replace(/\s/gu, "")].length });
  };

  /** A text caret at (x, y) of a line of `size`: it moves behind each letter as it comes (by the font's own widths) and
   *  shows by `keys`, the blinks of cursor.mjs's caretKeys. */
  const caret = (x, y, size, color, text, weight, track, begin, dur, keys) => {
    const letters = [...String(text)], each = dur / Math.max(1, letters.length);
    const steps = [{ at: 0, value: 0, easing: "hold" }, ...letters.map((_, i) => ({ at: Math.round((begin + (i + 1) * each) * 1000) / 1000,
      value: width(letters.slice(0, i + 1).join(""), size, weight, track), easing: "hold" }))];
    const node = rect({ x, y: y + size * 0.14, width: Math.max(2, Math.round(size * 0.07)), height: size * 1.02, fill: color,
      animate: [{ property: "offsetX", keyframes: steps }, { property: "opacity", keyframes: keys }] });
    CARETS.add(node);
    return node;
  };

  /** A caret blinks until its field loses focus, which may be after its scene ends: its blinks stop with the scene. */
  // Nodes an end (k.outro `from`) takes away inside itself: the scene leaves them out where the film placed them too,
  // so a card written in the scene and handed to the end is not seen twice.
  const GONE = new WeakSet();
  const holdsGone = (n) => !!n && typeof n === "object" && Array.isArray(n.children) && n.children.some((c) => GONE.has(c) || holdsGone(c));
  // Copied only along the way to such a node, and a copy keeps what the kit knows of the node (its cues, its card).
  const withoutGone = (nodes) => nodes.filter((n) => !GONE.has(n)).map((n) => {
    if (!holdsGone(n)) return n;
    const copy = { ...n, children: withoutGone(n.children) };
    for (const known of [CUES, CARDS, SLIDERS]) if (known.has(n)) known.set(copy, known.get(n));
    return copy;
  });

  const endCarets = (children, dur) => {
    const walk = (node, at) => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) return node.forEach((n) => walk(n, at));
      const t = at + (node.at || 0);
      if (CARETS.has(node)) {
        const room = dur - t - 0.001;
        for (const a of node.animate || []) a.keyframes = a.keyframes.filter((k, i) => i === 0 || k.at <= room);
      }
      for (const child of node.children || []) walk(child, t);
    };
    if (typeof dur === "number") walk(children, 0);
  };

  /** Keys of a value held until `start` and moved to `v1` by `end` on `curve`: never two keys at one time, so a move
   *  that starts at 0 is two keys, not three (the engine refuses a key at the time of the key before it). */
  const held = (v0, v1, start, end, curve) => start > 0.0005
    ? [{ at: 0, value: v0, easing: "hold" }, { at: start, value: v0, easing: curve }, { at: Math.max(end, start + 0.001), value: v1 }]
    : [{ at: 0, value: v0, easing: curve }, { at: Math.max(end, 0.001), value: v1 }];

  /** A bar that draws itself from the left: an underline, a progress line. */
  const underline = (o) => cue(frame({ x: o.x, y: o.y, width: o.w, height: o.h || 10, layout: "none", radius: (o.h || 10) / 2, background: o.color || B.accent, at: o.at ?? 0,
    reveal: { from: "left", duration: o.dur || 0.3, easing: "house" } }, []), "draw", null, 0, o.dur || 0.3);

  /** A number that counts up to its value: "4,003" from 0, every digit as wide as the next so the line stands still.
   *  value: the number it lands on. o: x, y, role or size, at (when it appears and starts), dur (1.2), from (0),
   *  decimals (0 for a whole number, 1 otherwise), thousands ("," by default; true is ",", false or "" none), prefix, suffix (" km"), color, weight, align, w. */
  const count = (value, o) => {
    o = styled(o);
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`kit: k.count takes the number it lands on: k.count(4003, { x, y, role: "big" }); got ${JSON.stringify(value)}`);
    if (!o.size) throw new Error("kit: k.count has no size: give it size, or a role (big, title, lead...)");
    const decimals = o.decimals ?? (Number.isInteger(value) ? 0 : 1), thousands = o.thousands === true || o.thousands == null ? "," : o.thousands === false ? "" : o.thousands, prefix = o.prefix ?? "", suffix = o.suffix ?? "";
    const [whole, part] = Math.abs(value).toFixed(decimals).split(".");
    const written = `${prefix}${value < 0 ? "-" : ""}${thousands ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, thousands) : whole}${part ? `.${part}` : ""}${suffix}`;
    const weight = o.weight || B.weight, dur = o.dur ?? 1.2, look = face(weight);
    const node = text(written, { x: o.x ?? 0, y: o.y ?? 0, width: o.w ?? width(written, o.size, weight, o.track ?? TRACK) + o.size, height: o.size * 1.3, fontSize: o.size, lineHeight: 1.12,
      letterSpacing: o.size * (o.track ?? TRACK), color: o.color || B.ink, align: o.align || "left", typography: { ...look.typography, features: { tnum: 1 } },
      count: { value: o.from ?? 0, decimals, thousands, prefix, suffix }, ...(o.at != null ? { at: o.at } : {}),
      animate: [{ property: "number", from: o.from ?? 0, to: value, at: 0, duration: dur, easing: [0.12, 0.9, 0.2, 1] }] });
    return cue(node, "count", written, 0, dur);
  };

  /** A line that draws itself: a route, a chart's curve, an underline of any shape. d: the line as SVG path data
   *  (M L H V C Q Z) in the pixels of its box. o: x, y, w, h (the box), color (the accent), width (the stroke's, 8),
   *  at (when it starts), dur (1.2), cap ("round"), fill (a colour the shape takes once the line is whole). */
  const draw = (d, o = {}) => {
    if (typeof d !== "string" || !d.trim()) throw new Error('kit: k.draw takes the line as path data: k.draw("M0 200 C120 40 200 220 320 120", { x, y, w, h })');
    if (!(o.w > 0 && o.h > 0)) throw new Error("kit: k.draw needs the box the line is drawn in: { x, y, w, h }");
    const dur = o.dur ?? 1.2;
    return cue(path({ x: o.x ?? 0, y: o.y ?? 0, width: o.w, height: o.h, d, stroke: { width: o.width ?? 8, color: o.color || B.accent, cap: o.cap || "round" }, draw: 0,
      ...(o.fill ? { fill: o.fill } : {}), ...(o.at != null ? { at: o.at } : {}),
      animate: [{ property: "drawProgress", from: 0, to: 1, at: 0, duration: dur, easing: [0.45, 0, 0.25, 1] }] }), "draw", null, 0, dur);
  };

  /** A box that pops in at `at` (grows with a small overshoot): a card, a bubble, a badge. children are placed inside it. */
  const pop = (children, o) => { const node = frame({ x: o.x, y: o.y, width: o.w, height: o.h, layout: "none", origin: "center", radius: o.radius ?? 28, clip: o.clip ?? false, ...(o.name ? { name: o.name } : {}),
    ...(o.bg ? { background: o.bg } : {}), ...(o.shadow ? { shadow: { x: 0, y: 24, blur: 48, color: o.shadow } } : {}), at: o.at ?? 0,
    motion: { enter: { from: { scale: o.from ?? 0.8, y: o.lift ?? 0 }, duration: o.dur || 0.28, easing: { kind: "overshoot" } } } }, children);
    return cue(node, "pop", said(node), 0, o.dur || 0.28); };

  /** A box that slides in from a side at `at` and settles: a window rising, a panel coming in. from: "bottom" | "top" | "left" | "right". */
  const slide = (children, o) => {
    const d = o.distance ?? (o.from === "left" || o.from === "right" ? o.w : o.h);
    const pose = { bottom: { y: d }, top: { y: -d }, left: { x: -d }, right: { x: d } }[o.from || "bottom"];
    const node = frame({ x: o.x ?? 0, y: o.y ?? 0, width: o.w, height: o.h, layout: "none", radius: o.radius ?? 0, clip: o.clip ?? false, ...(o.bg ? { background: o.bg } : {}), at: o.at ?? 0,
      motionBlur: o.blur ?? false, motion: { enter: { from: pose, duration: o.dur || 0.5, easing: "house" } } }, children);
    return cue(node, "slide", said(node), 0, o.dur || 0.5);
  };

  /** A box whose content is uncovered by a wipe at `at`. from: "bottom" | "top" | "left" | "right" | "center". */
  const wipe = (children, o) => { const node = frame({ x: o.x ?? 0, y: o.y ?? 0, width: o.w, height: o.h, layout: "none", radius: o.radius ?? 0, clip: true, ...(o.bg ? { background: o.bg } : {}), at: o.at ?? 0,
    reveal: { from: o.from || "bottom", duration: o.dur || 0.4, easing: "house" } }, children);
    return cue(node, "wipe", said(node), 0, o.dur || 0.4); };

  /** A pill that pops in: a button, a chip, a tag, laid out by the engine around its label (and its icon): as tall as two
   *  and a half times its text, a text and a half of room at each end. o.icon: a built-in icon's name (lucide: "check",
   *  "circle-check", "download", "play", "arrow-right"...); o.press: the second (in the same time as `at`) it is pressed:
   *  its face dips, and a pointer must click it then, or the film is refused. */
  const pill = (label, o = {}) => {
    const ink = o.color, heavy = o.weight ?? 600;   // a role's ink and weight are for text on the page; a label is semibold on its colour
    o = styled({ ...o, role: o.role ?? (o.size ? undefined : B.frame ? "ui-body" : undefined) });
    const size = o.size || 56, padX = size * 1.4, padY = size * 0.6, t = o.press != null ? o.press - (o.at ?? 0) : null, curve = [0.4, 0, 0.6, 1];
    if (t != null && !(t >= 0)) throw new Error(`kit: "${label}" is pressed before it is there: press at its \`at\` or later`);
    const kids = [...(o.icon ? [icon(o.icon, { size: Math.round(size * 1.1), color: o.iconColor || ink || "#ffffff", strokeWidth: 2.2 })] : []),
      T(label, { size, weight: heavy, color: ink || "#ffffff", hug: true })];
    // The face pops in around its middle and, pressed, dips there: one chain of its scale, since the engine takes one
    // owner of a property (a motion and an animation of one scale fight), with the pop's lift beside it.
    const pop = [0.34, 1.56, 0.64, 1], low = t == null ? 0 : Math.max(0.29, t - 0.07), deep = Math.max(t ?? 0, low + 0.04);
    const face = frame({ width: o.w ?? "hug", height: "hug", layout: "row", align: "center", justify: "center", gap: Math.round(size * 0.45),
      padding: { left: padX, right: padX, top: padY, bottom: padY }, background: o.bg || B.accent, radius: o.radius ?? size * 1.25, origin: "center",
      ...(o.shadow ? { shadow: { x: 0, y: size * 0.4, blur: size, color: o.shadow } } : {}),
      ...(t == null ? { motion: { enter: { from: { scale: 0.8, y: size * 0.3 }, duration: 0.28, easing: { kind: "overshoot" } } } } : {
        animate: [{ property: "scale", keyframes: [{ at: 0, value: 0.8, easing: pop }, { at: 0.28, value: 1, easing: "hold" }, { at: low, value: 1, easing: curve },
          { at: deep, value: 0.93, easing: curve }, { at: deep + 0.16, value: 1 }] },
        { property: "offsetY", keyframes: [{ at: 0, value: size * 0.3, easing: pop }, { at: 0.28, value: 0 }] }] }) }, kids);
    // The engine centres a box that hugs its contents only inside another box: the outer one holds the place (and the
    // name the pointer is held to). Two levels with its label: an interface nests deep, and the engine takes eight.
    const name = t != null ? mark("press", { t, label: String(label) }) : mark("card", {});
    const node = frame({ x: o.x, y: o.y, width: "hug", height: "hug", layout: "row", ...(o.at != null ? { at: o.at } : {}), name }, [face]);
    // A pill is a box a k.morph can turn into and out of (a status line between two cards): as large as the layout makes it.
    CARDS.set(node, { name, x: o.x, y: o.y, w: o.w, h: null, radius: o.radius ?? size * 1.25, bg: o.bg || B.accent });
    CUES.set(node, [{ kind: "pill", label: String(label), at: 0, lands: 0.28 }, ...(t != null ? [{ kind: "press", label: String(label), at: t - 0.06, lands: t }] : [])]);
    return node;
  };

  /** A dark status pill with an icon: "Reading your brief", "Exported · 1080 × 1080". A pill with its own defaults. */
  const status = (label, o = {}) => pill(label, { ...o, bg: o.bg ?? B.ink, color: o.color ?? "#ffffff", icon: o.icon, iconColor: o.iconColor ?? B.accent });

  /** A card laid out by the engine: its children one under another (or in a row), `gap` apart, `padding` from its edges,
   *  as tall as they need; give it `w`, and its rows (k.item) span it. o.from: "pop" brings it in as k.pop does. */
  const card = (children, o = {}) => {
    const base = B.frame ? size("ui-body") : 30, pad = o.padding ?? Math.round(base * 1.1), pops = o.from === "pop";
    const look = { layout: o.layout || "column", gap: o.gap ?? Math.round(base * 0.5), padding: pad, align: o.align || "start", background: o.bg || "#ffffff",
      radius: o.radius ?? 28, clip: o.clip ?? false, ...(o.shadow ? { shadow: { x: 0, y: 24, blur: 48, color: o.shadow } } : {}) };
    // Named, so the wrapper can measure it where the layout put it, for k.turn and the pointer. One level: an interface
    // nests deep, and the engine takes eight. A card that pops in grows around its middle, which the engine does for a
    // box that hugs its contents only inside another: that one is two.
    const name = mark("card", {}), place = { name, x: o.x, y: o.y, width: o.w ?? "hug", height: o.h ?? "hug", ...(o.at != null ? { at: o.at } : {}) };
    const node = pops
      ? frame({ ...place, layout: "column" }, [frame({ width: o.w != null ? "fill" : "hug", height: o.h != null ? "fill" : "hug", ...look, origin: "center",
        motion: { enter: { from: { scale: 0.85 }, duration: 0.3, easing: { kind: "overshoot" } } } }, children)])
      : frame({ ...place, ...look }, children);
    CARDS.set(node, { name, x: o.x, y: o.y, w: o.w, h: o.h, radius: o.radius ?? 28, bg: o.bg || "#ffffff" });
    return pops ? cue(node, "pop", said(node), 0, 0.3) : node;
  };

  /** A row of a card spanning it: a label at its start (and an icon before it), a value at its end. Strings take the
   *  roles `ui-label` and `ui-body`; nodes are placed as they are. */
  const item = (left, right, o = {}) => {
    const unit = B.frame ? size("ui-body") : 30;
    const side = (v, role) => (typeof v === "string" || typeof v === "number" ? T(String(v), { role, hug: true, ...(o.color ? { color: o.color } : {}) }) : v);
    const start = [...(o.icon ? [icon(o.icon, { size: o.iconSize ?? unit, color: o.iconColor || B.accent, strokeWidth: 2.2 })] : []), side(left, o.leftRole || "ui-label")];
    return frame({ width: "fill", height: "hug", layout: "row", justify: "space-between", align: "center", gap: o.gap ?? 16 }, [
      frame({ width: "hug", height: "hug", layout: "row", align: "center", gap: Math.round(unit * 0.4) }, start),
      ...(right != null ? [side(right, o.rightRole || "ui-body")] : []),
    ]);
  };

  /** A slider whose fill and knob are one: both go from `from` to `to` (shares of its width) over `dur` from `at`, on one
   *  curve. Its knob is a drag a pointer must make (a k.cursor `drag` from the knob's start to its end at those times).
   *  o.labels: the words under it, spread from its start to its end (["720", "1080", "1440"]), or each at its share
   *  ([{ at: 0.5, text: "1080" }]), every one centred on its place and kept inside the slider; o.badge: a pill over the
   *  knob that rides with it ("Best"), coming in at o.badgeAt (the end of the drag by default). The slider is as tall as
   *  all of it, so a card that holds it lays the rest around it. */
  const slider = (o) => {
    if (!(o && o.w > 0)) throw new Error("kit: a slider needs its width: k.slider({ w, from, to, at, dur })");
    const w = o.w, knob = o.knob ?? Math.round((B.frame ? size("ui-body") : 30) * 0.95), th = Math.max(4, Math.round(knob * 0.26));
    const x0 = (o.from ?? 0) * w, x1 = (o.to ?? 1) * w, t0 = o.at ?? 0, t1 = t0 + (o.dur ?? 0.5), curve = [0.45, 0, 0.25, 1], color = o.color || B.accent;
    const moved = (from, to) => held(from, to, t0, t1, curve);
    const small = B.frame ? size("ui-label") : 22, gap = Math.round(small * 0.5);
    // The badge: a pill as wide as k.pill makes it (its label hugged, a label and a half of room at each end), centred on the knob.
    const badgeW = o.badge ? Math.ceil(width(o.badge, small, 600) * 1.02) + 2 + small * 2.8 : 0, badgeH = o.badge ? Math.round(small * 2.2) : 0;
    const top = o.badge ? badgeH + gap : 0;
    const marks = (o.labels || []).map((l, i, all) => (typeof l === "object" ? l : { at: all.length > 1 ? i / (all.length - 1) : 0, text: l }));
    const below = marks.length ? gap + Math.round(small * 1.3) : 0;
    const label = (m) => {
      const lw = width(String(m.text), small, 500);
      return T(String(m.text), { x: Math.round(Math.min(w - lw, Math.max(0, m.at * w - lw / 2))), y: top + knob + gap, role: B.frame ? "ui-label" : undefined, size: small, hug: true });
    };
    const knobName = mark("drag", { t: t0, until: t1, dx: x1 - x0, label: "the slider's knob" });
    const node = frame({ x: o.x, y: o.y, width: w, height: top + knob + below, layout: "none" }, [
      rect({ x: 0, y: top + (knob - th) / 2, width: w, height: th, radius: th / 2, fill: o.track || fade(B.ink, 0.12) }),
      frame({ x: 0, y: top + (knob - th) / 2, width: Math.max(0.01, x0), height: th, layout: "none", radius: th / 2, background: color,
        animate: [{ property: "width", keyframes: moved(Math.max(0.01, x0), Math.max(0.01, x1)) }] }, []),
      frame({ x: x0 - knob / 2, y: top, width: knob, height: knob, layout: "none", radius: knob / 2, background: o.knobBg || "#ffffff",
        name: knobName, animate: [{ property: "offsetX", keyframes: moved(0, x1 - x0) }] },
        [rect({ x: 0, y: 0, width: knob, height: knob, radius: knob / 2, fill: o.knobBg || "#ffffff", strokeColor: color, strokeWidth: Math.max(2, Math.round(knob * 0.11)) })]),
      ...marks.map(label),
      ...(o.badge ? [frame({ x: x0 - badgeW / 2, y: 0, width: badgeW, height: badgeH, layout: "none", animate: [{ property: "offsetX", keyframes: moved(0, x1 - x0) }] },
        [pill(o.badge, { x: 0, y: 0, size: small, at: o.badgeAt ?? t1, bg: o.badgeBg || color, color: o.badgeColor || "#ffffff" })])] : []),
    ]);
    SLIDERS.set(node, { knob: knobName, t0, t1, dx: x1 - x0 });
    return cue(node, "drag", null, t0, t1);
  };

  /** Mark `node` pressed at `t` (seconds from its own start): a `press` moment for the score. */
  const pressed = (node, t, label) => {
    if (!(t >= 0)) throw new Error(`kit: "${label}" is pressed before it is there: press at its \`at\` or later`);
    CUES.set(node, [...(CUES.get(node) || []), { kind: "press", label, at: t - 0.06, lands: t }]);
  };

  /** A round tick that pops in. o.clicked: it is ticked by a click (a checkbox): a pointer must click it on its `at`. */
  const check = (o) => {
    const s = o.size || 48, k = s / 48;
    const node = cue(pop([path({ x: 0, y: 0, width: s, height: s, d: `M${13 * k} ${25 * k} L${21 * k} ${33 * k} L${35 * k} ${16 * k}`, stroke: { width: 5 * k, color: o.color || "#ffffff", cap: "round" } })],
      { x: o.x, y: o.y, w: s, h: s, radius: s / 2, bg: o.bg || B.accent, at: o.at, from: 0.4, ...(o.clicked ? { name: mark("press", { t: 0, label: "a tick" }) } : {}) }), "check", null, 0, 0.28);
    if (o.clicked) pressed(node, 0, "a tick");
    return node;
  };

  /** A picture or a video in a rounded box. file: a handle from p.add(). o.from: "pop" | "bottom" | "left" | ... | none. */
  /** Ready looks as the engine's effects. looks: a name, { name: { its numbers } }, or a list of them, applied in order. */
  const effectsOf = (looks, what) => (Array.isArray(looks) ? looks : [looks]).flatMap((look) => typeof look === "string" ? [[look, {}]] : Object.entries(look || {})).map(([kind, params]) => {
    if (!LOOKS.includes(kind)) throw new Error(`kit: ${what} knows the looks ${LOOKS.join(", ")}; not "${kind}"`);
    return { kind, params: { ...LOOK_DEFAULTS[kind], ...params } };
  });
  /** The look of the whole picture, over everything under it: film grain, a vignette, colour fringes, a tube screen.
   *  Composed like a scene, above the scenes it grades, for as long as they play:
   *    p.compose(k.grade(["grain", "vignette"]), { at: 0, dur: TOTAL, name: "grade" });
   *  looks: "grain" (amount 0.07, size), "vignette" (strength), "aberration" (amount, px), "bloom" (threshold, intensity),
   *  "light-leak" (intensity), "crt", "halftone" (cell, color), "glitch" (amount), "dot-matrix" (cell, color), "glow"
   *  (radius, intensity, color); a look with its numbers is { grain: { amount: 0.12 } }. Two quiet ones at most. */
  const grade = (looks = ["grain", "vignette"]) => adjustment({ effects: effectsOf(looks, "k.grade") });

  const picture = (file, o) => {
    const inner = [media({ file, x: 0, y: 0, width: o.w, height: o.h, fit: o.fit || "cover", ...(o.look ? { effects: effectsOf(o.look, "k.picture") } : {}) })];
    const box = { ...o, clip: true, radius: o.radius ?? 24 };
    if (o.from === "pop") return cue(pop(inner, { ...box, from: 0.8 }), "picture", null, 0, 0.28);
    if (o.from) return cue(slide(inner, { ...box, blur: true }), "picture", null, 0, o.dur || 0.5);
    return frame({ x: o.x, y: o.y, width: o.w, height: o.h, layout: "none", radius: box.radius, clip: true, ...(o.at != null ? { at: o.at } : {}), ...(o.shadow ? { shadow: { x: 0, y: 24, blur: 48, color: o.shadow } } : {}) }, inner);
  };

  /** A pointer that travels to things on the screen and clicks, types, drags or rests on them: the harness's cursor kit
   *  (lib/kits/cursor), the same in every template. steps: [{ at, click | type | drag | hover | move: { x, y, w, h } or [x, y] }]
   *  in the scene's coordinates; `at` is when it arrives and presses, the travel before it is worked out; a type step's
   *  `text` is typed into its box (o.text: { size, color, weight }); a drag's `to` is where it lets go (`until`).
   *  o: { w, h } the scene's size, pointer "arrow" | "hand" | "finger", size, speed, from, leave. Notes a click, a typed
   *  text, a drag and every travel for the score (kinds click, type, drag, move). */
  /** The pointer's steps with every node it aims at turned into its box, where the engine laid it out, in the coordinates
   *  of the pointer (`from`: where the pointer is drawn, measured too). A step may name a node instead of a box: a button
   *  (`click`, at its press if no `at` is given), a field (`type`), anything (`move`), a k.slider (`drag`: from its knob's
   *  start to its end, at the slider's own times). Null while a node has not been measured. */
  const aim = (steps, from) => {
    let unknown = !from;
    const isNode = (v) => v && typeof v === "object" && !Array.isArray(v) && !(typeof v.w === "number" && typeof v.x === "number");
    const boxOfNode = (node) => {
      let name = typeof node.name === "string" && /^mf-[a-z]+:\d+$/.test(node.name) ? node.name : null;
      if (!name) {
        try { node.name = name = mark("aim", {}); } catch { throw new Error("kit: k.cursor can aim only at a node the kit or the film made: give it the node itself"); }
      }
      const got = measured(name);
      if (!got || !from) { unknown = true; return null; }
      return { name, at: (got.at || 0) - (from.at || 0), box: { x: got.x - from.x, y: got.y - from.y, w: got.w, h: got.h } };
    };
    const out = steps.map((step) => {
      const s = { ...step };
      for (const key of ["click", "type", "move"]) {
        if (!isNode(step[key])) continue;
        const found = boxOfNode(step[key]);
        if (!found) return s;
        s[key] = key === "move" ? [found.box.x + found.box.w / 2, found.box.y + found.box.h / 2] : found.box;
        // A button pressed at its own time is clicked then (its press counts from its own start, a step from the pointer's).
        const pressed = /^mf-press:(\d+)$/.exec(found.name), info = pressed && POINTER.get(Number(pressed[1]));
        if (s.at == null && info && typeof info.t === "number") s.at = +(found.at + info.t).toFixed(3);
        if (s.at == null) throw new Error(`kit: k.cursor { ${key}: ... } needs its \`at\` (only a pressed button has a time of its own)`);
      }
      if (isNode(step.drag)) {
        const slider = SLIDERS.get(step.drag);
        if (!slider) throw new Error("kit: k.cursor { drag: node } takes a k.slider; anything else is dragged by points: { drag: [x, y], to: [x, y] }");
        const got = measured(slider.knob);
        if (!got || !from) { unknown = true; return s; }
        const cx = got.x - from.x + got.w / 2, cy = got.y - from.y + got.h / 2;
        // The knob's drag counts from the slider's start, which the knob shares (it has no `at` of its own).
        const shift = (got.at || 0) - (from.at || 0);
        Object.assign(s, { drag: [Math.round(cx), Math.round(cy)], to: [Math.round(cx + slider.dx), Math.round(cy)],
          at: s.at ?? +(shift + slider.t0).toFixed(3), until: s.until ?? +(shift + slider.t1).toFixed(3) });
      }
      return s;
    });
    return unknown ? null : out;
  };

  const cursor = (steps, o) => {
    // Its name first: where the pointer is drawn is measured too, so a target's box is read in the pointer's own coordinates.
    const name = mark("cursor", null), id = Number(name.split(":")[1]);
    const aimed = aim(steps, measured(name));
    if (!aimed) {
      // A target the layout has not placed yet: the first build only measures, and this pointer is drawn in the second.
      POINTER.set(id, { clicks: [], drags: [] });
      return frame({ name, x: 0, y: 0, width: o.w, height: o.h, layout: "none" }, []);
    }
    const c = cursorPlan(aimed, { ...o, frame: { w: o.w, h: o.h } });
    const look = POINTERS[c.pointer], k = c.size / look.h, pw = look.w * k, ph = c.size;
    const [tx, ty] = [look.tip[0] * k, look.tip[1] * k];
    // The pointer is drawn in a box whose middle is its tip, so it presses (scales) about the tip.
    const drawn = look.round
      ? rect({ x: pw - tx, y: ph - ty, width: pw, height: ph, radius: pw / 2, fill: look.fill, strokeColor: look.stroke, strokeWidth: look.line * k })
      : path({ x: pw - tx, y: ph - ty, width: pw, height: ph, d: scaled(look.d, k), fill: look.fill, stroke: { width: look.line * k, color: look.stroke } });
    const keys = (list, by = 0) => list.map((key) => ({ at: key.at, value: key.value + by, easing: key.easing }));
    const pointer = frame({ x: 0, y: 0, width: pw * 2, height: ph * 2, layout: "none", origin: "center",
      animate: [{ property: "offsetX", keyframes: keys(c.tracks.x, -pw) }, { property: "offsetY", keyframes: keys(c.tracks.y, -ph) },
        { property: "scale", keyframes: keys(c.tracks.scale) }, { property: "opacity", keyframes: keys(c.tracks.opacity) }] }, [drawn]);
    const R = c.ripple.radius;
    const rings = c.ripples.map((r) => frame({ x: r.x - R, y: r.y - R, width: R * 2, height: R * 2, layout: "none", origin: "center", at: r.at,
      animate: [{ property: "scale", keyframes: [{ at: 0, value: 0.3, easing: [0.42, 0, 0.58, 1] }, { at: c.ripple.dur, value: 1 }] },
        { property: "opacity", keyframes: [{ at: 0, value: 0.45, easing: [0.42, 0, 0.58, 1] }, { at: c.ripple.dur, value: 0 }] }] },
      [rect({ x: 0, y: 0, width: R * 2, height: R * 2, radius: R, fill: "rgba(255,255,255,0.35)", strokeColor: "rgba(11,18,32,0.35)", strokeWidth: 3 })]));
    const typed = c.typing.flatMap((t) => {
      const b = t.box, size = o.text?.size ?? Math.round(b.h * 0.42), pad = b.h * 0.4, weight = o.text?.weight ?? 500, ink = o.text?.color ?? B.ink;
      const x = b.x + pad, y = b.y + (b.h - size * 1.3) / 2;
      return [T(t.text, { x, y, w: Math.max(size, b.w - 2 * pad), size, weight, color: ink,
        motion: { by: "character", from: { opacity: 0 }, at: t.at, duration: t.dur, overlap: 0, easing: "linear" } }),   // as k.type: a letter shows in its own slot
        caret(x, y, size, ink, t.text, weight, TRACK, t.at, t.dur, caretKeys(t))];
    });
    POINTER.set(id, { clicks: c.ripples.map((r) => ({ at: r.at, x: r.x, y: r.y })), drags: c.drags });
    const node = frame({ x: 0, y: 0, width: o.w, height: o.h, layout: "none", name }, [...typed, ...rings, pointer]);
    if (node && typeof node === "object") CUES.set(node, c.moments.map((m) => ({ kind: m.kind, label: m.label ?? null, at: m.t, lands: m.lands, ...(m.keys ? { keys: m.keys } : {}) })));
    return node;
  };

  /** One box that turns from state to state without a cut: a field that becomes a status line, a status line that
   *  opens into a card, a card that grows into the next, and back, as a design tool's smart animate carries one frame
   *  through its states. states: [{ at, card, turn }], in order; card a k.card, k.pill or k.status (laid out by the
   *  engine and measured by the kit, as Framer Motion and GSAP's Flip measure a page: the agent never writes a size), or a
   *  box { x, y, w, h, radius, bg } with what stands in it in `children`; at the second the turn into it begins (the
   *  first state's, when it comes in); turn how long that turn takes (o.turn, 0.4 by default). The times of what stands in
   *  a state (an item's `at`, a pill's `press`) are counted from its own `at`. A card given no x and y stands in the
   *  middle of the frame. One ground of the engine turns, its width, height, place and corners on one curve; a ground of
   *  a near colour crosses into it over most of the turn, and between light and dark it changes in the few frames when the
   *  old state's words are gone, so the box is never a muddy grey; what stands in a state rides with the box, the old
   *  going over the turn's first 0.45 and the new coming in from 0.35 to 0.85, so the box is never empty. The last state
   *  stays to the end of the scene, or k.outro(logo, { from: <the morph> }) takes it away. o.shadow a colour: the box's
   *  shadow; o.enter false: the first state is there from its `at`, without fading in. */
  const morph = (states, o = {}) => morphOf(states, o, true);

  /** One card turning into another without a cut: k.morph of two states, from and to, the turn at o.at taking o.dur
   *  (0.4 by default); the times of what stands in the cards are the scene's own, and the cards stand where they were
   *  placed. Boxes { x, y, w, h, radius, bg } take what stands in them from o.before and o.after. */
  const turn = (from, to, o = {}) => morphOf([{ at: 0, card: from, children: o.before }, { at: o.at ?? 0, card: to, children: o.after, turn: o.dur ?? 0.4 }],
    { enter: false, center: false }, false);

  /** How light a CSS colour is, 0 to 1 (a colour it cannot read is taken for a middle grey). */
  const lightness = (c) => {
    const s = String(c || "").trim(), hex = /^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s), rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
    const parts = hex ? (hex[1].length === 3 ? [...hex[1]].map((d) => parseInt(d + d, 16)) : [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16))) : rgb ? rgb.slice(1, 4).map(Number) : null;
    return parts ? (0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]) / 255 : 0.5;
  };

  const morphOf = (states, o, local) => {
    if (!Array.isArray(states) || !states.length) throw new Error("kit: k.morph takes the box's states in order: [{ at: 0, card: k.card([...]) }, { at: 1.6, card: k.status(\"...\") }]");
    const W = o.w ?? B.frame?.w, H = o.h ?? B.frame?.h, curve = [0.65, 0, 0.35, 1], n = states.length, enter = o.enter !== false;
    const boxes = states.map((st, i) => {
      if (!st || typeof st !== "object" || !st.card) throw new Error(`kit: state ${i + 1} of k.morph has no card: { at, card: k.card([...]) }`);
      const b = boxOf(st.card, st.children);
      if (!b.placed && o.center !== false) {
        if (!(W > 0 && H > 0)) throw new Error("kit: k.morph stands a card with no x and y in the middle of the frame: kit(ctx, { frame: { w, h } }), or give the card its x and y");
        b.x = Math.round((W - b.w) / 2); b.y = Math.round((H - b.h) / 2);
      }
      return b;
    });
    const at = states.map((st, i) => Number(st.at ?? (i ? NaN : 0))), dur = states.map((st, i) => (i ? Number(st.turn ?? o.turn ?? 0.4) : 0));
    for (let i = 0; i < n; i++) {
      if (!(at[i] >= 0)) throw new Error(`kit: state ${i + 1} of k.morph needs its \`at\`: the second the turn into it begins`);
      if (i && !(dur[i] > 0)) throw new Error(`kit: the turn into state ${i + 1} of k.morph needs a length: turn: 0.4`);
      if (i && at[i] < at[i - 1] + dur[i - 1] - 1e-6)
        throw new Error(`kit: state ${i + 1} of k.morph turns in at ${at[i]} s, before the turn into state ${i} is over at ${+(at[i - 1] + dur[i - 1]).toFixed(3)} s: start it later, or make that turn shorter`);
    }
    // Keys of a property along the states, at times counted from `zero`: held in each state, moving over the share
    // [from, to] of every turn. Never two keys at one time; nothing before the node's start.
    const keysOf = (points, zero = 0) => {
      const keys = [];
      for (const [t0, value, easing] of points) {
        const t = Math.max(0, +(t0 - zero).toFixed(4)), last = keys[keys.length - 1];
        if (last && t <= last.at + 0.0005) Object.assign(last, { value, easing }); else keys.push({ at: t, value, easing });
      }
      return keys.length > 1 && keys.some((k) => k.value !== keys[0].value) ? keys : null;
    };
    const track = (property, value, from = 0, to = 1) => {
      const points = [[0, value(0), "hold"]];
      for (let i = 1; i < n; i++) points.push([at[i] + dur[i] * from, value(i - 1), curve], [at[i] + dur[i] * to, value(i), "hold"]);
      const keyframes = keysOf(points);
      return keyframes ? [{ property, keyframes }] : [];
    };
    const b0 = boxes[0];
    const moving = [...track("width", (i) => boxes[i].w), ...track("height", (i) => boxes[i].h), ...track("offsetX", (i) => boxes[i].x - b0.x),
      ...track("offsetY", (i) => boxes[i].y - b0.y), ...track("radius", (i) => boxes[i].r)];
    const comes = enter ? [{ property: "opacity", keyframes: held(0, 1, at[0], at[0] + 0.25, curve) }] : [];
    const ground = (bg, more, extra = {}) => rect({ x: b0.x, y: b0.y, width: b0.w, height: b0.h, radius: b0.r, fill: bg, ...extra, animate: [...moving, ...more] });
    const grounds = [ground(b0.bg, comes, o.shadow ? { shadow: { x: 0, y: 24, blur: 48, color: o.shadow } } : {})];
    // A ground of every new colour over the one before. Near colours cross over most of the turn; light and dark change
    // in the frames when the old state's words are gone (they go over its first 0.45), so no frame is a muddy grey.
    for (let i = 1, top = b0.bg; i < n; i++) {
      if (boxes[i].bg === top) continue;
      const far = Math.abs(lightness(boxes[i].bg) - lightness(top)) > 0.35, [p, q] = far ? [0.38, 0.48] : [0.15, 0.6];
      grounds.push(ground(boxes[i].bg, [{ property: "opacity", keyframes: held(0, 1, at[i] + dur[i] * p, at[i] + dur[i] * q, curve) }]));
      top = boxes[i].bg;
    }
    // What stands in each state is seen through a window that is the box itself: it opens from where the box was and
    // closes into where it goes, its corner on the box's corner, so nothing of a state stands out of the box while it
    // turns, and at rest the window is the state's own place (where the pointer finds its buttons).
    const contents = boxes.map((b, i) => {
      const start = local ? at[i] : 0;
      const points = { opacity: [[0, i || !enter ? 0 : 1, "hold"]], width: [[0, b.w, "hold"]], height: [[0, b.h, "hold"]], offsetX: [[0, 0, "hold"]], offsetY: [[0, 0, "hold"]] };
      const from = (key, value) => points[key].splice(0, 1, [0, value, "hold"]);
      if (i === 0) points.opacity = enter ? [[0, 0, "hold"], [at[0], 0, curve], [at[0] + 0.25, 1, "hold"]] : [[0, 1, "hold"]];
      if (i > 0) {
        const q = boxes[i - 1], t = at[i], d = dur[i];
        points.opacity.push([t + d * 0.35, 0, curve], [t + d * 0.85, 1, "hold"]);
        for (const [key, was, is] of [["width", q.w, b.w], ["height", q.h, b.h], ["offsetX", q.x - b.x, 0], ["offsetY", q.y - b.y, 0]]) {
          from(key, was);
          points[key].push([t, was, curve], [t + d, is, "hold"]);
        }
      }
      if (i < n - 1) {
        const q = boxes[i + 1], t = at[i + 1], d = dur[i + 1];
        points.opacity.push([t, 1, curve], [t + d * 0.45, 0, "hold"]);
        for (const [key, is, goes] of [["width", b.w, q.w], ["height", b.h, q.h], ["offsetX", 0, q.x - b.x], ["offsetY", 0, q.y - b.y]])
          points[key].push([t, is, curve], [t + d, goes, "hold"]);
      }
      const animate = Object.entries(points).map(([property, list]) => [property, keysOf(list, start)]).filter(([, k]) => k).map(([property, keyframes]) => ({ property, keyframes }));
      const inside = { ...b.node, x: 0, y: 0 };
      for (const known of [CUES, CARDS, SLIDERS]) if (known.has(b.node)) known.set(inside, known.get(b.node));
      return frame({ x: b.x, y: b.y, width: b.w, height: b.h, layout: "none", clip: true, radius: b.r, ...(start ? { at: +start.toFixed(4) } : {}), animate }, [inside]);
    });
    const right = Math.max(...boxes.map((b) => b.x + b.w)), bottom = Math.max(...boxes.map((b) => b.y + b.h));
    const node = frame({ x: 0, y: 0, width: W > 0 ? W : right, height: H > 0 ? H : bottom, layout: "none" }, [...grounds, ...contents]);
    CUES.set(node, [...(enter ? [{ kind: "pop", label: said(boxes[0].node), at: at[0], lands: at[0] + 0.25 }] : []),
      ...boxes.slice(1).map((b, j) => ({ kind: "turn", label: said(b.node), at: at[j + 1], lands: at[j + 1] + dur[j + 1] }))]);
    return node;
  };

  /** Where a turn's card stands and how large it is: a k.card as the engine laid it out (measured by the wrapper's
   *  first build, film.mjs; until then a guess, and the film is built again), or a box with its contents. */
  const boxOf = (v, children) => {
    const card = CARDS.get(v);
    if (card) {
      const got = measured(card.name);
      if (!got && (card.w == null || card.h == null)) globalThis.__pureMotionMeasure = true;
      const w = card.w ?? got?.w ?? 600, h = card.h ?? got?.h ?? 400;
      return { node: v, x: card.x ?? 0, y: card.y ?? 0, w, h, r: Math.min(card.radius, w / 2, h / 2), bg: card.bg, placed: card.x != null || card.y != null };
    }
    if (!(v && typeof v === "object" && v.w > 0 && v.h > 0))
      throw new Error("kit: k.morph and k.turn go from card to card: give them k.card, k.pill or k.status, or boxes { x, y, w, h, radius, bg }");
    const r = Math.min(v.radius ?? v.r ?? 28, v.w / 2, v.h / 2), bg = v.bg || "#ffffff";
    // A box's contents stand on its own ground (the same colour as the box that turns), so the layout check reads them as a card's.
    return { x: v.x ?? 0, y: v.y ?? 0, w: v.w, h: v.h, r, bg, placed: v.x != null || v.y != null, node: frame({ x: v.x ?? 0, y: v.y ?? 0, width: v.w, height: v.h, layout: "none", radius: r, background: bg }, children || []) };
  };

  /** The end of a film: the brand's logo and its site, one under the other in the middle of the frame. o.url the site
   *  (or any line: "Try it free"), o.line a smaller line under it, o.at when it begins, o.from a k.card (or any node) the
   *  scene was showing: it goes down and away as the logo comes, so the end is never an empty box; o.logoW the logo's
   *  width (two fifths of the frame's short side), o.w and o.h the scene's size (the kit's frame by default), o.color. A
   *  trial agent spent two minutes on its own end and left a dark empty plate in it. */
  const outro = (logo, o = {}) => {
    const W = o.w ?? B.frame?.w, H = o.h ?? B.frame?.h, at = o.at ?? 0;
    if (!(W > 0 && H > 0)) throw new Error("kit: k.outro needs the scene's size: kit(ctx, { frame: { w, h } }) or { w, h }");
    const aspect = logo && logo.width > 0 && logo.height > 0 ? logo.width / logo.height : 1;
    const lw = Math.round(o.logoW ?? Math.min(W, H) * 0.42), lh = Math.round(lw / aspect);
    const urlSize = size("lead"), lineSize = size("label"), gap = Math.round(urlSize * 0.7);
    const words = [o.url, o.line].filter(Boolean);
    const height = lh + (o.url ? gap + urlSize * 1.3 : 0) + (o.line ? urlSize * 0.4 + lineSize * 1.3 : 0);
    let y = Math.round((H - height) / 2);
    const kids = [];
    if (o.from) {
      // The card goes inside the end; the scene leaves out the card itself where the film placed it too (k.scene).
      GONE.add(o.from);
      kids.push({ ...o.from, animate: [...(o.from.animate || []),
        { property: "opacity", keyframes: held(1, 0, at, at + 0.35, [0.45, 0, 0.55, 1]) },
        { property: "offsetY", keyframes: held(0, 28, at, at + 0.35, [0.45, 0, 0.55, 1]) }] });
    }
    kids.push(pop([media({ file: logo, x: 0, y: 0, width: lw, height: lh, fit: "contain" })], { x: Math.round((W - lw) / 2), y, w: lw, h: lh, radius: 0, at: at + 0.2, dur: 0.4 }));
    y += lh + gap;
    if (o.url) {
      const tw = width(String(o.url), urlSize, B.weight);
      kids.push(rise(String(o.url), { role: "lead", ...(o.color ? { color: o.color } : {}), x: Math.round((W - tw) / 2), y, at: at + 0.45 }));
      y += urlSize * 1.3 + urlSize * 0.4;
    }
    if (o.line) {
      const tw = width(String(o.line), lineSize, B.weight);
      kids.push(rise(String(o.line), { role: "label", x: Math.round((W - tw) / 2), y, at: at + 0.6 }));
    }
    return cue(frame({ x: 0, y: 0, width: W, height: H, layout: "none" }, kids), "outro", words.join(" ") || null, at + 0.2, at + 0.6);
  };

  // ---- One shape turning into the next, and a cloud of points going from form to form ----
  // A trial agent rebuilt a reel whose trick was "continuous geometric morphing": circle into square into triangle
  // into flower, a sheet of dots curling into a sphere, a torus and a cube. With nothing in the kit for either it cut
  // between still shapes and wrote 60 lines of its own 3D for dots that barely changed form.
  const TAU = Math.PI * 2, RING = 48, SMOOTH = [0.65, 0, 0.35, 1];
  const sides = (k) => (th) => {
    const step = TAU / k, phi = ((((th + Math.PI / 2) % step) + step) % step) - step / 2;
    return Math.cos(step / 2) / Math.cos(phi);
  };
  /** Every shape as its distance from its middle by angle (0 to the right, a quarter turn down), so any two share one
   *  skeleton of RING points and turn into each other point by point. A corner is the vertex up. */
  const OUTLINES = {
    circle: () => 1,
    square: (th) => Math.pow(Math.pow(Math.abs(Math.cos(th)), 5) + Math.pow(Math.abs(Math.sin(th)), 5), -1 / 5),
    triangle: sides(3), diamond: sides(4), hexagon: sides(6),
    star: (th) => 0.55 + 0.45 * Math.pow((Math.cos(5 * (th + Math.PI / 2)) + 1) / 2, 1.5),
    flower: (th) => 0.8 + 0.2 * Math.cos(6 * (th + Math.PI / 2)),
    blob: (th) => 0.9 + 0.07 * Math.sin(3 * th + 0.6) + 0.05 * Math.cos(5 * th + 1.3),
  };
  /** A shape's path in a box `size` wide: RING points round it, its corners a little rounded, as large as a circle of
   *  0.88 of the box would be (never past the box), joined by one cubic curve each (Catmull-Rom). `turned`: radians the
   *  box it is drawn in will have turned when it shows, drawn turned back by as much so it stands upright then. */
  const outline = (name, size, turned = 0) => {
    const f = OUTLINES[name];
    if (!f) throw new Error(`kit: k.shapes knows ${Object.keys(OUTLINES).join(", ")}; not "${name}"`);
    const step = TAU / RING, angle = (i) => -Math.PI / 2 + i * step;
    const radii = Array.from({ length: RING }, (_, i) => (f(angle(i) + turned - step / 2) + f(angle(i) + turned) + f(angle(i) + turned + step / 2)) / 3);
    const even = Math.sqrt(radii.reduce((sum, r) => sum + r * r, 0) * step / 2 / Math.PI);
    const scale = Math.min(0.88 / even, 1 / Math.max(...radii)), R = size / 2;
    const pts = radii.map((r, i) => [R + R * scale * r * Math.cos(angle(i)), R + R * scale * r * Math.sin(angle(i))]);
    const at = (i) => pts[(i + RING) % RING], n = (v) => Math.round(v * 10) / 10;
    let d = `M${n(pts[0][0])} ${n(pts[0][1])}`;
    for (let i = 0; i < RING; i++) {
      const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      d += ` C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])} ${n(p2[1])}`;
    }
    return d + " Z";
  };
  /** Keys from points [t, value, easing] in order: never two at one time, nothing before 0. */
  const chain = (points) => {
    const keys = [];
    for (const [t0, value, easing] of points) {
      const t = Math.max(0, +t0.toFixed(4)), last = keys[keys.length - 1];
      if (last && t <= last.at + 0.0005) Object.assign(last, { value, easing }); else keys.push({ at: t, value, easing });
    }
    return keys.length > 1 ? keys : [...keys, { ...keys[0], at: keys[0].at + 0.001 }];
  };
  /** When each state of a sequence begins, in seconds of the scene: o.times, one a state (the first is when the first
   *  comes, so `at` may be left out), or the first at o.at and one every o.every; each turn taking `turn`. A trial agent
   *  gave one time a state where the kit read one a turn, and was refused: times one fewer than the
   *  states are still read as the turns after `at`. Refused when a turn starts before the one before it is over. */
  const stateTimes = (count, o, turn, what) => {
    const given = o.times;
    if (given != null && !(Array.isArray(given) && (given.length === count || given.length === count - 1) && given.every((t) => t >= 0)))
      throw new Error(`kit: ${what} takes \`times\`, one for each of its ${count} states (the second each comes, in the scene), or \`at\` and \`every\``);
    const each = given && given.length === count;
    if (each && o.at != null && Math.abs(o.at - given[0]) > 1e-6)
      throw new Error(`kit: ${what} has \`at: ${o.at}\` and its first time ${given[0]}: they are the same moment, give one of them`);
    const at = each ? given[0] : (o.at ?? 0), times = [at];
    for (let i = 1; i < count; i++) times.push(given ? given[each ? i : i - 1] : at + i * (o.every ?? 0.7));
    for (let i = 1; i < count; i++) {
      const free = times[i - 1] + (i > 1 ? turn : 0.3);
      if (!(times[i] >= free - 1e-6)) throw new Error(`kit: ${what} turns into its state ${i + 1} at ${times[i]} s, before the one before is there at ${+free.toFixed(3)} s: give it later times, a larger \`every\`, or a shorter \`turn\``);
    }
    return times;
  };
  const frameSize = (o, what) => {
    const W = o.w ?? B.frame?.w, H = o.h ?? B.frame?.h;
    if (!(W > 0 && H > 0)) throw new Error(`kit: ${what} needs the scene's size: kit(ctx, { frame: { w, h } })`);
    return [W, H];
  };

  /** One shape that turns into the next: a circle into a square, a triangle, a flower, on one skeleton so every turn is
   *  smooth, its colour crossing with it and the shape turning `spin` degrees each time. names: "circle", "square",
   *  "triangle", "diamond", "hexagon", "star", "flower", "blob". o: x, y (its middle; the frame's by default), size
   *  (a quarter of the frame's short side), times (when each shape comes, one a shape, in seconds of the scene) or at
   *  (when the first pops in) and every (0.7), turn (0.4), colors (one a shape, repeated) or color, spin (90), box (true or a colour: a selection box
   *  with handles that turns with it), labels (true: "01 / CIRCLE", or your own words for each), until (when it pops
   *  out), enter (false: there from `at` without popping in). */
  const shapes = (names, o = {}) => {
    if (!Array.isArray(names) || !names.length) throw new Error('kit: k.shapes takes the shapes in order: k.shapes(["circle", "square", "triangle"], { at, every })');
    const [W, H] = frameSize(o, "k.shapes"), n = names.length, turn = o.turn ?? 0.4;
    const size = Math.round(o.size ?? Math.min(W, H) * 0.25), cx = o.x ?? W / 2, cy = o.y ?? H / 2;
    const scene = stateTimes(n, o, turn, "k.shapes"), at = scene[0], times = scene.map((t) => t - at);   // the group starts at the first
    const colors = o.colors || [o.color || B.accent], color = (i) => colors[i % colors.length], spin = o.spin ?? 90;
    // Each shape drawn turned back by the turns before it, so it lands upright and the turning shows only on the way.
    const d = names.map((name, j) => outline(name, size, (j * spin * Math.PI) / 180));
    const end = o.until != null ? o.until - at : null;
    if (end != null && !(end > times[n - 1] + turn)) throw new Error(`kit: k.shapes goes at ${o.until} s, before its last turn is over at ${+(at + times[n - 1] + turn).toFixed(3)} s`);
    // One path a shape: it shows its own and turns into the next, and the next path takes over where the turn ends.
    const paths = names.map((_, j) => {
      const start = j ? times[j] + turn : 0, last = j === n - 1, turns = last ? null : times[j + 1] - start;
      return path({ x: 0, y: 0, width: size, height: size, d: d[j], fill: color(j), ...(start ? { at: +start.toFixed(4) } : {}),
        ...(last ? {} : { morphTo: d[j + 1], duration: +(times[j + 1] + turn - start + 0.02).toFixed(4), animate: [
          { property: "morphProgress", keyframes: held(0, 1, turns, turns + turn, SMOOTH) },
          ...(color(j) !== color(j + 1) ? [{ property: "color", keyframes: held(color(j), color(j + 1), turns, turns + turn, SMOOTH) }] : [])] }) });
    });
    const line = o.box === true ? B.muted : o.box, pad = size * 0.12, box = size + 2 * pad, handle = Math.max(6, Math.round(size * 0.035));
    const frameBox = line ? [rect({ x: -pad, y: -pad, width: box, height: box, fill: "rgba(0,0,0,0)", strokeColor: line, strokeWidth: Math.max(1.5, size * 0.006) }),
      ...[0, 0.5, 1].flatMap((u) => [0, 0.5, 1].filter((v) => u !== 0.5 || v !== 0.5).map((v) =>
        rect({ x: -pad + u * box - handle / 2, y: -pad + v * box - handle / 2, width: handle, height: handle, fill: line })))] : [];
    const turning = chain([[0, 0, "hold"], ...names.slice(1).flatMap((_, i) => [[times[i + 1], i * spin, SMOOTH], [times[i + 1] + turn, (i + 1) * spin, "hold"]])]);
    const popping = [...(o.enter === false ? [[0, 1, "hold"]] : [[0, 0.001, [0.34, 1.56, 0.64, 1]], [0.3, 1, "hold"]]),
      ...(end != null ? [[end - 0.25, 1, [0.55, 0, 1, 0.45]], [end, 0.001, "hold"]] : [])];
    const body = frame({ x: cx - size / 2, y: cy - size / 2, width: size, height: size, layout: "none", origin: "center",
      animate: [...(spin ? [{ property: "rotation", keyframes: turning }] : []), ...(popping.length > 1 ? [{ property: "scale", keyframes: chain(popping) }] : [])] },
      [...frameBox, ...paths]);
    // The shape's name beside its box, upright while the box turns: each from its shape's arrival to the next's.
    const words = o.labels === true ? names.map((name, i) => `${String(i + 1).padStart(2, "0")} / ${name.toUpperCase()}`) : Array.isArray(o.labels) ? o.labels : [];
    const lx = cx + box * Math.SQRT1_2 + size * 0.04, ly = cy - box * 0.62;   // clear of the box's corner however far it has turned
    const labels = words.slice(0, n).map((said, i) => {
      const from = i ? times[i] + turn * 0.5 : 0.2, to = i < n - 1 ? times[i + 1] + turn * 0.5 : end;
      return frame({ x: 0, y: 0, width: W, height: H, layout: "none", at: +from.toFixed(4), ...(to != null ? { duration: +(to - from).toFixed(4) } : {}) },
        [T(String(said), { x: lx, y: ly, role: "label", color: o.labelColor ?? B.muted, motion: { by: "character", from: { opacity: 0 }, duration: 0.16, overlap: 0.4, easing: "house" } })]);
    });
    const node = frame({ x: 0, y: 0, width: W, height: H, layout: "none", ...(at ? { at } : {}), ...(end != null ? { duration: +(end + 0.01).toFixed(4) } : {}) }, [body, ...labels]);
    CUES.set(node, [{ kind: "pop", label: names[0], at: 0, lands: 0.3 }, ...names.slice(1).map((name, i) => ({ kind: "turn", label: name, at: times[i + 1], lands: times[i + 1] + turn }))]);
    return node;
  };

  /** One line icon that draws itself into the next: a magnifier into a tick, a tick into a heart. The engine turns
   *  any outline into any other, so the icons need nothing in common. names: icons of the built-in set (the same
   *  names k.pill and k.status take: "search", "check", "heart", "sparkles", "play", "bell"...), in order.
   *  o: x, y (its middle; the frame's by default), size (a fifth of the frame's short side), times (when each icon
   *  comes, one an icon, in seconds of the scene) or at and every (0.8), turn (0.45), color (the accent), stroke (the
   *  line's width on the icon's 24-unit grid, 2), plate (true or a colour: a rounded square under it, an app icon),
   *  until (when it pops out), enter (false: there from `at` without popping in). One name alone is that icon,
   *  popped in and left as it is: an arrow in a button, a tick beside a line. */
  const icons = (names, o = {}) => {
    if (typeof names === "string") names = [names];
    if (!Array.isArray(names) || !names.length) throw new Error('kit: k.icons takes an icon or several in order: k.icons(["search", "check", "heart"], { at, every })');
    const [W, H] = frameSize(o, "k.icons"), n = names.length, turn = o.turn ?? 0.45;
    const size = Math.round(o.size ?? Math.min(W, H) * 0.2), cx = o.x ?? W / 2, cy = o.y ?? H / 2;
    const scene = stateTimes(n, { ...o, every: o.every ?? 0.8 }, turn, "k.icons"), at = scene[0], times = scene.map((t) => t - at);
    const end = o.until != null ? o.until - at : null;
    if (end != null && !(end > times[n - 1] + turn)) throw new Error(`kit: k.icons goes at ${o.until} s, before its last turn is over at ${+(at + times[n - 1] + turn).toFixed(3)} s`);
    const color = o.color || B.accent, drawn = names.map((name) => icon(name, { size, color, strokeWidth: o.stroke ?? 2 }));
    const lines = drawn.map((node, j) => {
      const start = j ? times[j] + turn : 0, last = j === n - 1, turns = last ? null : times[j + 1] - start;
      return path({ x: 0, y: 0, width: size, height: size, d: node.d, fill: node.fill, stroke: node.stroke, ...(start ? { at: +start.toFixed(4) } : {}),
        ...(last ? {} : { morphTo: drawn[j + 1].d, duration: +(times[j + 1] + turn - start + 0.02).toFixed(4),
          animate: [{ property: "morphProgress", keyframes: held(0, 1, turns, turns + turn, SMOOTH) }] }) });
    });
    const pad = size * 0.32, ground = o.plate === true ? B.ink : o.plate;
    const plate = ground ? [rect({ x: -pad, y: -pad, width: size + 2 * pad, height: size + 2 * pad, radius: (size + 2 * pad) * 0.24, fill: ground })] : [];
    const popping = [...(o.enter === false ? [[0, 1, "hold"]] : [[0, 0.001, [0.34, 1.56, 0.64, 1]], [0.3, 1, "hold"]]),
      ...(end != null ? [[end - 0.25, 1, [0.55, 0, 1, 0.45]], [end, 0.001, "hold"]] : [])];
    const node = frame({ x: cx - size / 2, y: cy - size / 2, width: size, height: size, layout: "none", origin: "center", ...(at ? { at } : {}), ...(end != null ? { duration: +(end + 0.01).toFixed(4) } : {}),
      ...(popping.length > 1 ? { animate: [{ property: "scale", keyframes: chain(popping) }] } : {}) }, [...plate, ...lines]);
    CUES.set(node, [{ kind: "pop", label: names[0], at: 0, lands: 0.3 }, ...names.slice(1).map((name, i) => ({ kind: "turn", label: name, at: times[i + 1], lands: times[i + 1] + turn }))]);
    return node;
  };

  // A cloud of points: every form is the same number of points in space, matched one to one, so a form turns into the
  // next point by point. Drawn as dots whose places are read fifteen times a second and joined straight: the curve of
  // every move is in those readings (the turns accelerate and settle), and a straight line between two of them is the
  // sampling of it, not a timing of its own.
  const POINT_RATE = 15, SOLID = new Set(["sphere", "torus", "cube"]);
  const TILT = { grid: 0, wave: 58, sphere: 16, torus: 64, cube: 24, ring: 0, flower: 0 };
  const forms = (count, w, h, size, amp) => {
    const cols = Math.max(2, Math.round(Math.sqrt(count * w / h))), rows = Math.max(2, Math.round(count / cols)), n = cols * rows;
    const grid = Array.from({ length: n }, (_, i) => [((i % cols) / (cols - 1) - 0.5) * w, (Math.floor(i / cols) / (rows - 1) - 0.5) * h, 0]);
    const R = size / 2, gold = Math.PI * (3 - Math.sqrt(5));
    const sphere = Array.from({ length: n }, (_, i) => {
      const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y);
      return [Math.cos(i * gold) * r * R, y * R, Math.sin(i * gold) * r * R];
    });
    const torus = Array.from({ length: n }, (_, i) => {
      const u = (Math.floor(i / rows) / cols) * TAU, v = ((i % rows) / rows) * TAU, big = R * 0.68, small = R * 0.3;
      return [(big + small * Math.cos(v)) * Math.cos(u), small * Math.sin(v), (big + small * Math.cos(v)) * Math.sin(u)];
    });
    const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    const corner = (k) => [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1].map((c) => c * R * 0.58);
    const box = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map(([a, b, c]) => a + 2 * b + 4 * c);
    const cube = Array.from({ length: n }, (_, i) => {
      const [e, f] = edges[i % 12], u = (Math.floor(i / 12) + 0.5) / Math.ceil(n / 12), p = corner(box[e]), q = corner(box[f]);
      return p.map((c, k) => c + (q[k] - c) * u);
    });
    const ring = Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TAU - Math.PI / 2) * R, Math.sin((i / n) * TAU - Math.PI / 2) * R, 0]);
    const flower = Array.from({ length: n }, (_, i) => [Math.cos(i * gold) * R * Math.sqrt((i + 0.5) / n), Math.sin(i * gold) * R * Math.sqrt((i + 0.5) / n), 0]);
    const wave = (t) => grid.map(([x, y]) => [x, y, amp * (Math.sin(x / w * TAU * 1.5 + t * 3.2) + 0.6 * Math.sin(y / h * TAU + t * 2.1))]);
    return { n, all: { grid: () => grid, wave, sphere: () => sphere, torus: () => torus, cube: () => cube, ring: () => ring, flower: () => flower } };
  };

  /** A cloud of dots that turns from form to form: a flat grid, a moving wave of it seen from above, a sphere, a torus,
   *  a cube, a ring, a flower of dots (a sunflower's spiral); the solid ones turn round. forms: their names in order.
   *  o: x, y (the cloud's middle), w, h (the grid's and the wave's size: most of the frame), size (the solid forms':
   *  half the short side), n (dots, 400 at most 900), dot (a dot's size), color, accent (a colour for some dots) and
   *  share (how many: 0.12), times (when each form comes, one a form) or at and every (1.2), turn (0.7), spin (degrees
   *  a second a solid form turns, 30),
   *  tilt (how far the camera looks down on all of them, degrees), until (when the dots go: needed). */
  const points = (names, o = {}) => {
    if (!Array.isArray(names) || !names.length) throw new Error('kit: k.points takes its forms in order: k.points(["grid", "wave", "sphere"], { at, every, until })');
    const [W, H] = frameSize(o, "k.points"), turn = o.turn ?? 0.7;
    const times = stateTimes(names.length, { ...o, every: o.every ?? 1.2 }, turn, "k.points"), at = times[0], end = o.until;
    if (!(o.until > at)) throw new Error("kit: k.points needs `until`: the second its dots go (the end of its scene, or before)");
    const wantDots = Math.min(900, Math.max(20, Math.round(o.n ?? 400)));
    const w = o.w ?? W * 0.86, h = o.h ?? H * 0.8, size = o.size ?? Math.min(W, H) * 0.5, cx = o.x ?? W / 2, cy = o.y ?? H / 2;
    const { n, all } = forms(wantDots, w, h, size, o.amp ?? Math.min(w, h) * 0.07);
    for (const name of names) if (!all[name]) throw new Error(`kit: k.points knows ${Object.keys(all).join(", ")}; not "${name}"`);
    if (!(end > times[times.length - 1] + turn)) throw new Error(`kit: k.points goes at ${end} s, before its last turn is over`);
    const dot = o.dot ?? Math.max(3, Math.round(Math.min(W, H) * 0.007)), color = o.color || B.ink, spin = (o.spin ?? 30) * Math.PI / 180;
    const tiltOf = (name) => ((o.tilt ?? TILT[name]) * Math.PI) / 180, focal = Math.max(W, H) * 1.6;
    const ease = (u) => { u = Math.min(1, Math.max(0, u)); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };
    // What the cloud is at t: the form (or two forms and how far the turn between them is), and the camera.
    const state = (t) => {
      let i = 0;
      while (i + 1 < names.length && t >= times[i + 1]) i++;
      if (i > 0 && t < times[i] + turn) return { from: names[i - 1], to: names[i], p: ease((t - times[i]) / turn) };
      return { from: names[i], to: names[i], p: 1 };
    };
    const steps = [];
    for (let t = at; t < end; t += 1 / POINT_RATE) steps.push(+t.toFixed(4));
    for (const t of [...times, ...times.map((t) => t + turn), end]) if (t >= at && t <= end) steps.push(+t.toFixed(4));
    const clock = [...new Set(steps)].sort((a, b) => a - b);
    // The turn of the solid forms, added up as it goes, so it never jumps when a form starts or stops turning.
    let angle = 0, last = at;
    const frames = clock.map((t) => {
      const s = state(t), solid = (s.p >= 1 ? +SOLID.has(s.to) : (1 - s.p) * SOLID.has(s.from) + s.p * SOLID.has(s.to));
      angle += spin * solid * (t - last); last = t;
      const tilt = s.p >= 1 ? tiltOf(s.to) : tiltOf(s.from) * (1 - s.p) + tiltOf(s.to) * s.p;
      const a = all[s.from](t - at), b = all[s.to](t - at), mix = s.p;
      const cosY = Math.cos(angle * solid), sinY = Math.sin(angle * solid), cosX = Math.cos(tilt), sinX = Math.sin(tilt);
      const grow = (i) => {   // the dots come from the middle out, and go the same way
        const reach = Math.hypot(b[i][0] / w, b[i][1] / h) * 0.5;
        return ease((t - at - reach * 0.4) / 0.35) * (1 - ease((t - (end - 0.35) + reach * 0.2) / 0.3));
      };
      return a.map((pa, i) => {
        const [x0, y0, z0] = pa.map((v, k) => v + (b[i][k] - v) * mix);
        const x1 = x0 * cosY + z0 * sinY, z1 = -x0 * sinY + z0 * cosY;
        const y2 = y0 * cosX - z1 * sinX, z2 = y0 * sinX + z1 * cosX, k = focal / (focal - z2);
        return [cx + x1 * k, cy + y2 * k, Math.max(0.001, k * grow(i))];
      });
    });
    // A dot: a circle at its first place, moved by offsets and scaled by depth about its middle (a rect scales from its
    // corner, so the offset takes the difference). Keys that lie on a straight line between their neighbours are left out.
    // Left out against the last key kept, so a slow drift is not thinned away a little at a time.
    const thin = (keys, room) => keys.filter((k, i) => {
      if (i === 0 || i === keys.length - 1) return (thin.kept = k, true);
      const a = thin.kept, b = keys[i + 1], f = (k.at - a.at) / (b.at - a.at);
      return Math.abs(a.value + (b.value - a.value) * f - k.value) > room ? (thin.kept = k, true) : false;
    });
    const r = dot / 2, accentOf = (i) => o.accent && ((i * 2654435761) % 1000) / 1000 < (o.share ?? 0.12);
    const dots = Array.from({ length: n }, (_, i) => {
      const [x0, y0] = frames[0][i], keysOf = (pick, room) => thin(clock.map((t, f) => ({ at: +(t - at).toFixed(4), value: +pick(frames[f][i]).toFixed(2) })), room);
      const shift = (v, s) => v - r * (s - 1);
      return rect({ x: +(x0 - r).toFixed(2), y: +(y0 - r).toFixed(2), width: dot, height: dot, radius: r, fill: accentOf(i) ? o.accent : color, animate: [
        { property: "offsetX", easing: "linear", keyframes: keysOf(([x, , s]) => shift(x - x0, s), 0.4) },
        { property: "offsetY", easing: "linear", keyframes: keysOf(([, y, s]) => shift(y - y0, s), 0.4) },
        { property: "scale", easing: "linear", keyframes: keysOf(([, , s]) => s, 0.02) }].filter((a) => a.keyframes.length > 1) });
    });
    const node = frame({ x: 0, y: 0, width: W, height: H, layout: "none", ...(at ? { at } : {}), duration: +(end - at + 0.01).toFixed(4) }, dots);
    CUES.set(node, [{ kind: "pop", label: names[0], at: 0, lands: 0.4 }, ...names.slice(1).map((name, i) => ({ kind: "turn", label: name, at: times[i + 1] - at, lands: times[i + 1] - at + turn }))]);
    return node;
  };

  /** A lit ground for a scene, drawn by the engine every frame: a wall or a studio with light falling on it, the light
   *  drifting slowly over the scene's life, the edges in soft shade. The first child of k.scene, under everything:
   *    k.scene([k.backdrop({ look: "window", dur: D }), ...], { w: W, h: H, dur: D })
   *  look: "window" (dark warm plaster, a window's light with its mullions), "studio" (light seamless paper, a floor
   *  and a soft spot), "stage" (dark, a pool of light on the floor), "night" (near black, a glow of the light colour).
   *  color: the wall, floor: the floor (studio, stage), light: the light's colour (night: the accent by default).
   *  light at: { x, y } as shares of the frame, where the light falls (behind what the scene shows); drift: how far
   *  it travels over the scene, a share of the short side. dur: the scene's length. x, y, w, h: the frame by default. */
  const backdrop = (o = {}) => {
    const look = BACKDROPS[o.look ?? "window"];
    if (!look) throw new Error(`kit: k.backdrop knows the looks ${Object.keys(BACKDROPS).join(", ")}; not "${o.look}"`);
    const w = o.w ?? B.frame?.w, h = o.h ?? B.frame?.h;
    if (!w || !h) throw new Error("kit: k.backdrop needs its size: give w and h, or the frame to kit(ctx, { frame: { w: W, h: H } })");
    if (!(o.dur > 0)) throw new Error("kit: k.backdrop needs dur, the scene's length, for its light to drift over it");
    const L = { ...look, ...(o.lightAt ? { cx: o.lightAt.x ?? look.cx, cy: o.lightAt.y ?? look.cy } : {}), drift: o.drift ?? look.drift };
    const wall = o.color ?? look.wall, floor = o.floor ?? look.floor ?? wall, light = o.light ?? look.light ?? B.accent;
    const glsl = backdropGlsl(L, rgb(wall, "color"), rgb(floor, "floor"), rgb(light, "light"));
    return rect({ x: o.x ?? 0, y: o.y ?? 0, width: w, height: h, fill: wall, name: o.name ?? "backdrop",
      effects: [{ kind: "shader", params: { glsl, drift: 0 } }],
      animate: [{ property: "effectParam", effectIndex: 0, effectParam: "drift", from: 0, to: 1, at: 0, duration: o.dur, easing: [0.45, 0, 0.55, 1] }] });
  };

  /** The root of a scene: a full frame with a background and a slow push, so nothing is ever static. */
  const scene = (children, o) => (children = withoutGone(children), endCarets(children, o.dur), frame({ width: o.w, height: o.h, layout: "none", origin: "center", background: o.bg || "#ffffff",
    animate: [{ property: "scale", from: 1, to: o.push ?? 1.04, at: 0, duration: o.dur, easing: "ease-in-out" }] }, children));

  return { T, rise, type, count, draw, underline, pop, slide, wipe, pill, status, card, item, slider, check, picture, cursor, morph, turn, shapes, icons, points, outro, grade, backdrop, scene, width, fit, size };
}

/** The looks of k.backdrop: colours, where the light falls and how it is shaped. Places are shares of the frame,
 *  sizes shares of its short side. cx, cy: the light's centre; hw, hh: its half width and height; soft: its edge;
 *  round: 1 for a soft round light, 0 for a window's box; lean: how it slants (light coming from the left);
 *  bars: a window's mullions in it; gain: how bright it is;
 *  ambient: how lit the wall is away from it; edge: how dark the frame's edges go; horizon: where a floor meets the
 *  wall (0 for none), pool: a pool of light on the floor; mottle: the grain of plaster or paper; drift: how far the
 *  light travels over the scene. */
const BACKDROPS = {
  window: { wall: "#2a211b", light: "#e9c9a0", cx: 0.66, cy: 0.42, hw: 0.26, hh: 0.32, soft: 0.1, round: 0, lean: 0.16, bars: 1, gain: 0.38, ambient: 0.4, edge: 0.9, horizon: 0, pool: 0, mottle: 0.07, drift: 0.08 },
  studio: { wall: "#e6e2dc", floor: "#d6d0c6", light: "#ffffff", cx: 0.5, cy: 0.38, hw: 0.55, hh: 0.4, soft: 0.45, round: 1, lean: 0, bars: 0, gain: 0.1, ambient: 0.8, edge: 0.5, horizon: 0.74, pool: 0.08, mottle: 0.012, drift: 0.06 },
  stage: { wall: "#141312", floor: "#1f1d1b", light: "#f3e6d2", cx: 0.5, cy: 0.38, hw: 0.42, hh: 0.36, soft: 0.4, round: 1, lean: 0, bars: 0, gain: 0.12, ambient: 0.35, edge: 1, horizon: 0.7, pool: 0.45, mottle: 0.03, drift: 0.05 },
  night: { wall: "#0b0b12", light: null, cx: 0.5, cy: 0.45, hw: 0.5, hh: 0.42, soft: 0.5, round: 1, lean: 0, bars: 0, gain: 0.32, ambient: 0.5, edge: 1, horizon: 0, pool: 0, mottle: 0.025, drift: 0.1 },
};

/** A #rrggbb colour as a GLSL vec3. */
const rgb = (hex, what) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) throw new Error(`kit: k.backdrop's ${what} must be a colour "#rrggbb", got "${hex}"`);
  const v = parseInt(m[1], 16), n = (c) => ((c & 255) / 255).toFixed(4);
  return `vec3(${n(v >> 16)}, ${n(v >> 8)}, ${n(v)})`;
};
const f = (v) => Number(v).toFixed(4);

/** The fragment of k.backdrop: one look baked in, the drift (0 to 1 over the scene) its one parameter. The noise
 *  hashes without sin, so every machine draws the same plaster. */
const backdropGlsl = (L, wall, floor, light) => `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), g = fract(p), u = g * g * (3.0 - 2.0 * g);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float sq(float x) { return x * x; }
vec4 pixel(vec2 uv) {
  vec2 res = u_resolution;
  float S = min(res.x, res.y);
  vec2 px = uv * res;
  // where the light falls: a soft slanted box, travelling as the scene goes on
  vec2 c = vec2(${f(L.cx)} * res.x + (u_drift - 0.5) * ${f(L.drift)} * S, ${f(L.cy)} * res.y);
  vec2 q = px - c;
  q.x -= q.y * ${f(L.lean)};
  vec2 hw = vec2(${f(L.hw)}, ${f(L.hh)}) * S;
  vec2 d2 = abs(q) - hw;
  float box = mix(length(max(d2, 0.0)) + min(max(d2.x, d2.y), 0.0), (length(q / hw) - 1.0) * min(hw.x, hw.y), ${f(L.round)});
  float soft = ${f(L.soft)} * S;
  float lit = 1.0 - smoothstep(-soft, soft, box);
  float bars = exp(-sq((q.x + hw.x * 0.08) / (0.03 * S))) * 0.32 + exp(-sq((q.y + hw.y * 0.24) / (0.026 * S))) * 0.26;
  lit *= 1.0 - ${f(L.bars)} * bars * smoothstep(0.0, 0.6, lit);
  lit *= 0.86 + 0.14 * smoothstep(hw.x, -hw.x, q.x);
  // the wall: lit near the light, in shade toward the frame's edges
  float far = length((px - mix(res * 0.5, c, 0.5)) / (0.5 * max(res.x, res.y)));
  float shade = mix(1.0, 1.0 - smoothstep(0.35, 1.25, far), ${f(L.edge)});
  vec3 col = ${wall} * mix(${f(L.ambient)}, 1.0, shade);
  // a floor meeting the wall in a soft fold, with a pool of light under the light
  float hz = ${f(L.horizon)};
  if (hz > 0.0) {
    float on = smoothstep(hz * res.y - 0.06 * S, hz * res.y + 0.1 * S, px.y);
    vec2 pq = vec2((px.x - c.x) / (0.55 * S), (px.y - hz * res.y - 0.12 * S) / (0.16 * S));
    float pool = exp(-dot(pq, pq)) * ${f(L.pool)};
    vec3 ground = ${floor} * mix(${f(L.ambient)}, 1.0, shade) + ${light} * pool;
    col = mix(col, ground, on);
    lit *= 1.0 - on;
  }
  col += ${light} * lit * ${f(L.gain)};
  // plaster or paper: a slow mottle and a fine grain, and a dither so the gradients never band
  float m = vnoise(px / (0.09 * S)) * 0.75 + vnoise(px / (0.018 * S)) * 0.25;
  col *= 1.0 + (m - 0.5) * ${f(L.mottle)} * 2.0;
  col += (hash(px) - 0.5) / 255.0;
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

/** A CSS colour of `hex` at `alpha`: the kit's muted ink. */
const fade = (hex, alpha) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return hex;
  const v = parseInt(m[1], 16);
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${alpha})`;
};

/** An SVG path's numbers multiplied by k (the cursor's pointers are drawn at their own size). */
const scaled = (d, k) => d.replace(/-?\d*\.?\d+/g, (n) => String(Math.round(Number(n) * k * 100) / 100));

/** Seconds of beat n on a grid: const b = beats(120, 0.43); b(4) is the fifth beat. */
export const beats = (bpm, first = 0) => {
  globalThis.__pureMotionGrid = { bpm, first };   // the film's grid, handed to its score with the moments
  return (n) => +(first + n * 60 / bpm).toFixed(3);
};
