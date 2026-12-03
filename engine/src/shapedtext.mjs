// A text as it is painted: its paragraph shaped and broken into lines, every glyph an outline of short steps in
// the text's own box, the outlines gathered into tokens (letters, words or lines) that a text motion moves each in
// its own stretch of the text's progress. A text drawn by a pen (`drawProgress`) is its outlines cut at a length.
import { shapedParagraph } from "./measure.mjs";
import { bendPoint, contourBounds, contourLength, outlineContours, parsePath, trimContours, validateBend } from "./outline.mjs";

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const isSpace = (code) => code === 32 || code === 10 || code === 9 || code === 13;

/** The first `round(words * p)` words of a text. */
export function truncateWords(text, p) {
  let words = 0, inWord = false;
  for (let i = 0; i < text.length; i++) {
    const ws = isSpace(text.charCodeAt(i));
    if (!ws && !inWord) words++;
    inWord = !ws;
  }
  const show = Math.round(words * p);
  if (show <= 0) return "";
  if (show >= words) return text;
  let count = 0;
  inWord = false;
  for (let i = 0; i < text.length; i++) {
    const ws = isSpace(text.charCodeAt(i));
    if (!ws && !inWord) count++;
    if (ws && inWord && count === show) return text.slice(0, i);
    inWord = !ws;
  }
  return text;
}

/** A token's own progress: with N tokens overlapping by `overlap` each has a stretch 1 / (1 + (N-1)(1-overlap))
 *  long, the last ending exactly at 1, so progress 1 is every token at rest whatever their number. */
export function tokenProgress(progress, index, count, overlap) {
  if (progress >= 1) return 1;
  if (count <= 1) return clamp01(progress);
  const d = 1 / (1 + (count - 1) * (1 - overlap));
  return clamp01((progress - index * d * (1 - overlap)) / d);
}
const bez = (t, a, b) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
/** The curves a text motion names: `linear`, `house` (0.16, 1, 0.3, 1), anything else ease-out. */
export function easeMotion(easing, p) {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (easing === "linear") return p;
  const [x1, y1, x2, y2] = easing === "house" ? [0.16, 1, 0.3, 1] : [0.215, 0.61, 0.355, 1];
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (bez(mid, x1, x2) < p) lo = mid;
    else hi = mid;
  }
  return bez((lo + hi) / 2, y1, y2);
}

/** Clusters gathered by line, by word or one by one; a cluster of spaces alone is no token. */
function tokensFor(clusters, text, by) {
  const words = [...text.matchAll(/\S+/gu)].map((match) => ({ start: match.index, end: match.index + match[0].length })), tokens = new Map();
  for (const cluster of clusters) {
    if (!text.slice(cluster.start, cluster.end).trim()) continue;
    let key;
    if (by === "line") key = `line:${cluster.line}`;
    else if (by === "word") {
      const overlaps = words.filter((word) => word.start < cluster.end && word.end > cluster.start);
      if (overlaps.length !== 1) throw new Error("typography: word motion cannot split a source cluster across words");
      key = `word:${cluster.line}:${overlaps[0].start}`;
    } else key = `cluster:${cluster.line}:${cluster.start}:${cluster.end}`;
    const token = tokens.get(key);
    if (token) {
      token.clusters.push(cluster);
      token.start = Math.min(token.start, cluster.start);
      token.end = Math.max(token.end, cluster.end);
    } else tokens.set(key, { start: cluster.start, end: cluster.end, clusters: [cluster] });
  }
  return [...tokens.values()].sort((a, b) => a.start - b.start);
}

/** `item`: a text item of the render list. Gives its tokens to paint (`contours`, `opacity`, `strokeScale`), the
 *  box their ink takes (null when nothing is seen) and whether the outlines are whole. */
export function textGeometry(face, item, layoutParagraph) {
  const type = item.typography, drawProgress = type.drawProgress ?? 1, motion = item.motion;
  if (!Number.isFinite(drawProgress) || drawProgress < 0 || drawProgress > 1) throw new Error("typography: drawProgress must be 0..1");
  if (!Number.isFinite(item.letterSpacing)) throw new Error("typography: letterSpacing must be finite");
  if (!Number.isFinite(item.textProgress) || item.textProgress < 0 || item.textProgress > 1) throw new Error("typography: textProgress must be 0..1");
  if (!motion && item.textMode === "scramble" && item.textProgress < 1) throw new Error("typography: shaped scramble reveal is unsupported; use cluster reveal or TextMotion");
  if (type.bend) validateBend(type.bend);
  const layout = shapedParagraph(face, { ...type, text: item.text, fontSize: item.fontSize, letterSpacing: item.letterSpacing, lineHeight: item.lineHeight, align: item.align }, item.width, layoutParagraph);
  const clusters = [];
  let pointCount = 0;
  for (const [lineIndex, line] of layout.lines.entries()) {
    const align = item.align === "left" ? 0 : item.align === "center" ? (item.width - line.advance) / 2 : item.width - line.advance, bySource = new Map();
    for (const run of line.runs) for (const glyph of run.shape.glyphs) {
      const x = align + run.x + glyph.x, key = `${glyph.start}:${glyph.end}`;
      let cluster = bySource.get(key);
      if (!cluster) {
        const origin = type.bend ? bendPoint([x, 0], type.bend) : [x, 0];
        cluster = { start: glyph.start, end: glyph.end, line: lineIndex, origin: [origin[0], origin[1] + line.baseline], contours: [] };
        bySource.set(key, cluster);
        clusters.push(cluster);
      }
      if (!glyph.path) continue;
      for (const contour of outlineContours(parsePath(glyph.path), run.shape.scale, x, glyph.y, type.bend)) {
        pointCount += contour.points.length;
        if (pointCount > 1e6) throw new Error("typography: text geometry exceeds 1000000 points");
        cluster.contours.push({ closed: contour.closed, points: contour.points.map(([px, py]) => [px, py + line.baseline]) });
      }
    }
  }
  const groups = tokensFor(clusters, item.text, motion?.by ?? "character");
  const revealEnd = item.textMode === "word" ? truncateWords(item.text, item.textProgress).length : Math.round(item.text.length * item.textProgress);
  const tokens = groups.map((token, index) => {
    let opacity = !motion && token.end > revealEnd ? 0 : 1, strokeScale = 1, contours = token.clusters.flatMap((cluster) => cluster.contours);
    if (motion) {
      const p = easeMotion(motion.easing, tokenProgress(item.textProgress, index, groups.length, motion.overlap)), rest = 1 - p;
      const scale = motion.from.scale + (1 - motion.from.scale) * p, [ox, oy] = token.clusters[0].origin;
      opacity = motion.from.opacity + (1 - motion.from.opacity) * p;
      strokeScale = Math.abs(scale);
      contours = contours.map((contour) => ({ ...contour, points: contour.points.map(([x, y]) => [ox + (x - ox) * scale + motion.from.x * rest, oy + (y - oy) * scale + motion.from.y * rest]) }));
    }
    return { contours, opacity, strokeScale };
  });
  // A text drawn by a pen: its outlines in their order, cut where the pen is. A whole text needs no measuring.
  let remaining = drawProgress === 1 ? 0 : tokens.reduce((sum, token) => sum + contourLength(token.contours), 0) * drawProgress;
  const painted = drawProgress === 1 ? tokens : tokens.map((token) => {
    const contours = trimContours(token.contours, remaining);
    remaining = Math.max(0, remaining - contourLength(token.contours));
    return { contours, opacity: token.opacity, strokeScale: token.strokeScale };
  });
  const ink = contourBounds(painted.filter((token) => token.opacity > 0).flatMap((token) => token.contours));
  const pad = (item.stroke && item.stroke.width > 0 ? item.stroke.width : drawProgress < 1 ? 0.5 : 0) * painted.reduce((max, token) => Math.max(max, token.strokeScale), 0) + 1;
  return { tokens: painted, bounds: ink ? { x: ink.x - pad, y: ink.y - pad, width: ink.width + 2 * pad, height: ink.height + 2 * pad } : null, complete: drawProgress === 1 };
}

/** Every text of a list of items, those inside groups and stencils too. */
export function textItems(items) {
  const found = [];
  for (const item of items) {
    if (item.kind === "text" && item.typography) found.push(item);
    if (item.kind === "group" || item.kind === "motion-blur") found.push(...textItems(item.children));
    if (item.matte) found.push(...textItems([item.matte.item]));
  }
  return found;
}
