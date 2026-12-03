// A text named by a font family alone, with no font file of the project: drawn by the canvas's own text (Skia
// picks the family among the machine's fonts, or a fallback), measured by the canvas, wrapped at words. A film of
// a template always names a font file and is shaped (shapedtext.mjs); this is for a script that does not.
import { easeMotion, tokenProgress, truncateWords } from "./shapedtext.mjs";

const FALLBACKS = new Map([["Inter", "sans-serif"], ["Geologica", "sans-serif"], ["Nunito", "sans-serif"], ["Figtree", "sans-serif"], ["Urbanist", "sans-serif"], ["Montserrat", "sans-serif"],
  ["Bangers", "cursive"], ["Chewy", "cursive"], ["Source Code Pro", "monospace"], ["monospace", "monospace"]]);
const GENERIC = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-serif", "ui-sans-serif", "ui-monospace", "ui-rounded", "math", "emoji", "fangsong"]);
const SCRAMBLE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#$%&", SENTINEL = "__no_such_family__";
const PUNCTUATION = /^[\p{P}\p{S}]+$/u;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const isSpace = (code) => code === 32 || code === 10 || code === 9 || code === 13;

/** The canvas's `font` for a text. */
export function fontString(item) {
  const raw = item.fontFamily, family = raw.includes(" ") && !raw.includes(",") && !raw.includes('"') ? `"${raw}"` : raw, fallback = FALLBACKS.get(raw);
  return `${item.italic ? "italic " : ""}${item.fontWeight} ${item.fontSize}px ${fallback && fallback !== raw ? `${family}, ${fallback}` : family}`;
}
export const firstFamily = (stack) => stack.split(",")[0]?.trim().replace(/^["']|["']$/g, "") ?? "";

/** A paragraph in the pieces a line may break between: words, with punctuation kept to the word it stands by. */
function breakTokens(paragraph) {
  const out = [];
  let lead = "";
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "word" }).segment(paragraph)) {
    const last = out.at(-1);
    if (!PUNCTUATION.test(segment)) {
      out.push(lead + segment);
      lead = "";
    } else if (last !== undefined && last.trim().length > 0) out[out.length - 1] = last + segment;
    else lead += segment;
  }
  return lead ? [...out, lead] : out;
}
/** A text in lines no wider than `maxWidth` by `measure(line)`; a word wider than that stands alone. */
export function wrapLines(text, maxWidth, measure) {
  const lines = [];
  for (const paragraph of text.split("\n")) {
    if (paragraph.length === 0 || !(maxWidth > 0)) {
      lines.push(paragraph);
      continue;
    }
    let line = "";
    for (const raw of breakTokens(paragraph)) {
      const token = raw.trim().length === 0 ? " " : raw;
      if (line === "" && token === " ") continue;
      if (line !== "" && token.trim().length > 0 && measure((line + token).trimEnd()) > maxWidth) {
        lines.push(line.trimEnd());
        line = token;
      } else line += token;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

/** The box of a text by the canvas `ctx`. A family the machine has not got is said, not drawn in another face. */
export function measurePlain(ctx, spec, maxWidth) {
  const family = firstFamily(spec.fontFamily), probe = (name) => { ctx.font = `96px "${name}"`; return ctx.measureText("HAMBURGEFONSTIV").width; };
  if (!GENERIC.has(family.toLowerCase()) && Math.abs(probe(family) - probe(SENTINEL)) < 0.01)
    throw new Error(`a font the document sets text in never applied: "${family}". Every frame would draw in a fallback typeface and the render would still report success. "${family}" is not on this machine: add its font file to the project (p.add) and name it in the text's typography.`);
  ctx.font = fontString(spec);
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${spec.letterSpacing}px`;
  const measure = (line) => ctx.measureText(line).width, lines = Number.isFinite(maxWidth) ? wrapLines(spec.text, maxWidth, measure) : spec.text.split("\n");
  return { lines, width: Math.max(0, ...lines.map(measure)), height: lines.length * spec.fontSize * spec.lineHeight };
}

/** A text uncovered up to `progress`: by letters, by words, or with letters still to come scrambled, the same
 *  scramble for the same text and progress wherever it is drawn. */
function revealed(text, progress, mode) {
  const p = clamp01(progress);
  if (p >= 1) return text;
  if (mode === "word") return truncateWords(text, p);
  if (mode !== "scramble") return text.slice(0, Math.max(0, Math.round(text.length * p)));
  const resolved = Math.floor(p * text.length + 1e-6), tick = Math.floor(p * 60);
  let out = "";
  for (let i = 0; i < text.length; i++) {
    if (i < resolved || isSpace(text.charCodeAt(i))) { out += text[i]; continue; }
    let h = (i * 374761393 + tick * 668265263) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    out += SCRAMBLE[((h ^ (h >>> 16)) >>> 0) % 66];
  }
  return out;
}

/** `metrics`: a cache of line metrics by font string. The fill is set by the caller. */
export function drawPlain(ctx, item, metrics) {
  const motion = item.motion, text = motion ? item.text : revealed(item.text, item.textProgress, item.textMode);
  if (text.length === 0) return;
  ctx.font = fontString(item);
  ctx.textAlign = item.align;
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${item.letterSpacing}px`;
  // A line's ascent and descent in whole pixels, as a browser lays a line out, measured on the alphabetic baseline.
  let line = metrics.get(ctx.font);
  if (!line) {
    ctx.textBaseline = "alphabetic";
    const m = ctx.measureText("Mg");
    metrics.set(ctx.font, (line = { ascent: Math.round(m.fontBoundingBoxAscent ?? item.fontSize * 0.8), descent: Math.round(m.fontBoundingBoxDescent ?? item.fontSize * 0.2) }));
  }
  const lineH = item.fontSize * item.lineHeight, firstY = (lineH - (line.ascent + line.descent)) / 2 + line.ascent, stroke = item.stroke;
  ctx.textBaseline = "alphabetic";
  if (stroke) {
    ctx.lineWidth = stroke.width * 2;
    ctx.strokeStyle = stroke.color;
    ctx.lineJoin = "round";
  }
  const width = (s) => ctx.measureText(s).width, lines = wrapLines(text, item.width, width);
  if (!(motion && item.textProgress < 1)) {
    const x = item.align === "left" ? 0 : item.align === "center" ? item.width / 2 : item.width;
    lines.forEach((s, i) => {
      if (s.length === 0) return;
      if (stroke) ctx.strokeText(s, x, firstY + i * lineH);
      ctx.fillText(s, x, firstY + i * lineH);
    });
    return;
  }
  // Tokens stand where the line's text before them ends, so the kerning between them stays the font's.
  const tokens = [];
  lines.forEach((s, at) => {
    if (motion.by === "line") { if (s.length > 0) tokens.push({ text: s, x: 0, line: at }); return; }
    if (motion.by === "word") { for (const m of s.matchAll(/\S+/g)) tokens.push({ text: m[0], x: width(s.slice(0, m.index)), line: at }); return; }
    let start = 0;
    for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)) {
      if (segment.trim().length > 0) tokens.push({ text: segment, x: width(s.slice(0, start)), line: at });
      start += segment.length;
    }
  });
  const starts = lines.map((s) => (item.align === "left" ? 0 : item.align === "center" ? (item.width - width(s)) / 2 : item.width - width(s)));
  ctx.textAlign = "left";
  tokens.forEach((token, index) => {
    const p = easeMotion(motion.easing, tokenProgress(item.textProgress, index, tokens.length, motion.overlap)), rest = 1 - p, alpha = motion.from.opacity + (1 - motion.from.opacity) * p;
    if (alpha <= 0) return;
    const tx = starts[token.line] + token.x + motion.from.x * rest, ty = firstY + token.line * lineH + motion.from.y * rest, scale = motion.from.scale + (1 - motion.from.scale) * p;
    ctx.save();
    ctx.globalAlpha *= alpha;
    if (scale !== 1) {
      ctx.translate(tx, ty);
      ctx.scale(scale, scale);
      ctx.translate(-tx, -ty);
    }
    if (stroke) ctx.strokeText(token.text, tx, ty);
    ctx.fillText(token.text, tx, ty);
    ctx.restore();
  });
}
