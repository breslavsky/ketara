// A paragraph laid out in lines: one font and one script, left to right or right to left (bidi-js, MIT), broken
// where Unicode allows a break (linebreak, MIT) and never inside a cluster. A line takes the longest stretch that
// fits its width; a word wider than the width stands alone and overflows. Spaces are kept and measured. No tabs,
// no hyphenation, no fallback to another font, no justification: a text of two scripts is split by its caller.
import bidiFactory from "bidi-js";
import LineBreaker from "linebreak";

const bidi = bidiFactory();
const graphemes = new Intl.Segmenter("und", { granularity: "grapheme" });
const TRAILING = new Set(["S", "WS", "B", "LRI", "RLI", "FSI", "PDI", "BN", "RLE", "LRE", "RLO", "LRO", "PDF"]);
const HARD = /\r\n|[\n\r\v\f\u0085\u2028\u2029]/gu;
const NO_INK = Object.freeze({ left: 0, top: 0, right: 0, bottom: 0 });

function validate(text, options, mixed) {
  if (!Number.isFinite(options.width) || options.width <= 0) throw new Error("typography: width must be positive and finite");
  if (options.lineHeight !== undefined && (!Number.isFinite(options.lineHeight) || options.lineHeight <= 0)) throw new Error("typography: lineHeight must be positive and finite");
  const script = options.script;
  if (!/^[A-Z][a-z]{3}$/.test(script) || ["Zyyy", "Zinh", "Zzzz"].includes(script)) throw new Error("typography: paragraph script must be a concrete ISO 15924 tag");
  let allowed;
  try {
    allowed = new RegExp(`^[\\p{Script_Extensions=${script}}\\p{Script_Extensions=Common}\\p{Script_Extensions=Inherited}]$`, "u");
  } catch {
    throw new Error(`typography: unsupported paragraph script ${script}`);
  }
  let offset = 0;
  for (const char of text) {
    if (char.length !== 1 || /[\uD800-\uDFFF]/u.test(char)) throw new Error(`typography: unsupported supplementary or malformed UTF-16 at ${offset}`);
    if (char === "\u00ad" || (/\p{Cc}/u.test(char) && !/[\n\r\v\f\u0085]/u.test(char))) throw new Error(`typography: unsupported control layout at UTF-16 ${offset}; tabs and soft hyphens require a separate policy`);
    if (!mixed && !allowed.test(char)) throw new Error(`typography: text outside paragraph script ${script} at UTF-16 ${offset}; itemize mixed scripts before layout`);
    offset += char.length;
  }
}

/** The lines the text itself asks for, by its line ends. */
function hardLines(text) {
  const lines = [];
  let start = 0;
  for (const match of text.matchAll(HARD)) {
    lines.push({ start, end: match.index, nextStart: match.index + match[0].length, break: "hard" });
    start = match.index + match[0].length;
  }
  lines.push({ start, end: text.length, nextStart: text.length, break: "end" });
  return lines;
}

/** A run shaped from a piece of the text, with its glyphs' characters counted in the whole text. */
function inWhole(shape, text, start) {
  if (start === 0 && shape.text === text) return shape;
  return Object.freeze({ ...shape, text, glyphs: Object.freeze(shape.glyphs.map((glyph) => Object.freeze({ ...glyph, start: start + glyph.start, end: start + glyph.end }))) });
}

/** One candidate line, `start..end` of the text: its runs by direction, shaped and put in the order they are seen. */
function shapeCandidate(face, text, start, end, base, embeddings, boundaries, options) {
  if (start === end) return { end, advance: 0, runs: Object.freeze([]) };
  const content = text.slice(start, end), levels = embeddings.levels.slice(start, end);
  for (let i = content.length - 1; i >= 0 && TRAILING.has(bidi.getBidiCharTypeName(content[i])); i--) levels[i] = base;
  const items = [], owner = new Uint32Array(content.length);
  let itemStart = 0;
  while (itemStart < content.length) {
    const level = levels[itemStart];
    let itemEnd = itemStart + 1;
    while (itemEnd < content.length && levels[itemEnd] === level) itemEnd++;
    if (!boundaries.has(start + itemStart) || !boundaries.has(start + itemEnd)) throw new Error(`typography: unsupported bidi boundary inside a grapheme at UTF-16 ${start + itemEnd}`);
    const direction = level & 1 ? "rtl" : "ltr";
    const shape = face.shapeRun(content, { ...options, direction, range: { start: itemStart, end: itemEnd } });
    owner.fill(items.length, itemStart, itemEnd);
    items.push({ start: start + itemStart, end: start + itemEnd, level, direction, shape: inWhole(shape, text, start) });
    itemStart = itemEnd;
  }
  const order = Array.from({ length: content.length }, (_, index) => index);
  const flips = bidi.getReorderSegments(content, { levels, paragraphs: [{ start: 0, end: content.length - 1, level: base }] });
  for (const [first, last] of flips) for (let left = first, right = last; left < right; left++, right--) [order[left], order[right]] = [order[right], order[left]];
  const seen = new Set(), runs = [];
  let advance = 0;
  for (const index of order) {
    const id = owner[index];
    if (seen.has(id)) continue;
    seen.add(id);
    runs.push(Object.freeze({ ...items[id], x: advance }));
    advance += items[id].shape.advance;
  }
  return { end, advance, runs: Object.freeze(runs) };
}

function union(a, b) {
  if (!a) return b;
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
}
function lineInk(runs, baseline) {
  let bounds;
  for (const run of runs) {
    if (!run.shape.glyphs.some((glyph) => glyph.path)) continue;
    const ink = run.shape.ink;
    bounds = union(bounds, { left: run.x + ink.left, top: baseline + ink.top, right: run.x + ink.right, bottom: baseline + ink.bottom });
  }
  return bounds;
}

/** `options`: `{ size, width, lineHeight?, axes?, features?, direction?, language?, script }`. */
export function layoutParagraph(face, text, options) {
  validate(text, options, face.mixed === true);      // a text of several fonts may be of several scripts (fallback.mjs)
  const shaping = { size: options.size, axes: options.axes, features: options.features, direction: options.direction, script: options.script, language: options.language };
  const metrics = face.shapeRun("", shaping);
  const height = options.lineHeight ?? metrics.ascent + metrics.descent + metrics.lineGap;
  const embeddings = bidi.getEmbeddingLevels(text, options.direction);
  const boundaries = new Set([0]);
  for (const segment of graphemes.segment(text)) boundaries.add(segment.index + segment.segment.length);
  const legal = [], breaker = new LineBreaker(text);
  for (let next = breaker.nextBreak(); next; next = breaker.nextBreak()) legal.push(next.position);
  const lines = [];
  let top = 0, width = 0, ink;
  for (const hard of hardLines(text)) {
    const base = embeddings.paragraphs.find((paragraph) => hard.start >= paragraph.start && hard.start <= paragraph.end)?.level ?? (options.direction === "rtl" ? 1 : 0);
    const ends = legal.filter((end) => end > hard.start && end < hard.end && boundaries.has(end));
    ends.push(hard.end);
    let start = hard.start;
    do {
      const remainder = shapeCandidate(face, text, start, hard.end, base, embeddings, boundaries, shaping);
      const clusters = remainder.runs.flatMap((run) => run.shape.glyphs);
      let first, fitting;
      for (const end of ends) {
        if (end <= start && start !== hard.end) continue;
        if (clusters.some((glyph) => glyph.start < end && end < glyph.end)) continue;
        const candidate = end === hard.end ? remainder : shapeCandidate(face, text, start, end, base, embeddings, boundaries, shaping);
        first ??= candidate;
        if (candidate.advance <= options.width) fitting = candidate;
      }
      const chosen = fitting ?? first, last = chosen.end === hard.end;
      const baseline = top + (height - metrics.ascent - metrics.descent) / 2 + metrics.ascent;
      const bounds = lineInk(chosen.runs, baseline);
      if (bounds) ink = union(ink, bounds);
      lines.push(Object.freeze({ start, end: chosen.end, nextStart: last ? hard.nextStart : chosen.end, break: last ? hard.break : "soft", direction: base & 1 ? "rtl" : "ltr",
        runs: chosen.runs, advance: chosen.advance, overflow: chosen.advance > options.width, ascent: metrics.ascent, descent: metrics.descent, lineGap: metrics.lineGap,
        top, baseline, height, ink: bounds ? Object.freeze(bounds) : NO_INK }));
      top += height;
      width = Math.max(width, chosen.advance);
      start = chosen.end;
    } while (start < hard.end);
  }
  return Object.freeze({ text, lines: Object.freeze(lines), width, height: top, ink: ink ? Object.freeze(ink) : NO_INK });
}
