// The fonts of a project ready to measure text with: a font is read once by its asset id and kept, a text is
// measured as the paragraph it will be drawn as (the same shaping, the same line breaks), so the box a layout
// gives a text is the box its glyphs take. Letter spacing follows each cluster the eye sees, the last too.
import { contourBounds, outlineContours, parsePath, validateBend } from "./outline.mjs";
import { measurePlain } from "./plaintext.mjs";
import { withFallback } from "./fallback.mjs";
import { loadTypeface } from "./typeface.mjs";

const MAX_FONTS = 8, FONT_BYTES = 32 * 1024 * 1024, RUN_BYTES = 512 * 1024;

/** The face with `spacing` pixels after every cluster of a run. */
export function spacedFace(face, spacing) {
  if (spacing === 0) return face;
  const outlines = new Map();
  return { ...face,
    shapeRun(text, options) {
      const run = face.shapeRun(text, options);
      let offset = 0, prior;
      const glyphs = run.glyphs.map((glyph) => {
        if (prior !== undefined && glyph.start !== prior) offset += spacing;
        prior = glyph.start;
        return { ...glyph, x: glyph.x + offset };
      });
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const glyph of glyphs) {
        if (!glyph.path) continue;
        if (!outlines.has(glyph.path)) outlines.set(glyph.path, contourBounds(outlineContours(parsePath(glyph.path), run.scale, 0, 0)));
        const ink = outlines.get(glyph.path);
        if (!ink) continue;
        left = Math.min(left, glyph.x + ink.x);
        top = Math.min(top, glyph.y + ink.y);
        right = Math.max(right, glyph.x + ink.x + ink.width);
        bottom = Math.max(bottom, glyph.y + ink.y + ink.height);
      }
      const ink = Number.isFinite(left) ? { left, top, right, bottom } : { left: 0, top: 0, right: 0, bottom: 0 };
      return { ...run, glyphs, ink, advance: run.advance + offset + (glyphs.length ? spacing : 0) };
    } };
}

/** `spec`: a text clip's text, size, spacing, line height and its `typography` fields. */
export function shapedParagraph(face, spec, width, layoutParagraph) {
  return layoutParagraph(spacedFace(face, spec.letterSpacing), spec.text, { size: spec.fontSize, width, lineHeight: spec.fontSize * spec.lineHeight,
    axes: spec.axes, features: spec.features, direction: spec.direction, language: spec.language, script: spec.script ?? "Latn" });
}

/** The box a bent paragraph's glyphs take. */
function bentInk(layout, contentWidth, align, bend) {
  validateBend(bend);
  const contours = [];
  for (const line of layout.lines) {
    const shift = align === "left" ? 0 : align === "center" ? (contentWidth - line.advance) / 2 : contentWidth - line.advance;
    for (const run of line.runs) for (const glyph of run.shape.glyphs) {
      if (!glyph.path) continue;
      for (const contour of outlineContours(parsePath(glyph.path), run.shape.scale, shift + run.x + glyph.x, glyph.y, bend))
        contours.push({ ...contour, points: contour.points.map(([x, y]) => [x, y + line.baseline]) });
    }
  }
  return contourBounds(contours);
}

/** `readFont(id)` gives a font asset's bytes. */
export function createFonts(readFont) {
  const fonts = new Map();     // id -> { face, bytes }, the least lately used first
  const joined = new Map();    // ids of a text's fonts -> the face of all of them together
  let bytes = 0, layoutParagraph = null;
  const touch = (id) => {
    const cached = fonts.get(id);
    if (!cached) return null;
    fonts.delete(id);
    fonts.set(id, cached);
    return cached.face;
  };
  const font = async (id) => {
    const cached = touch(id);
    if (cached) return cached;
    let face = null;
    try {
      if (!id) throw new Error("fontAssetId must not be empty");
      const data = await readFont(id), weight = data.byteLength + RUN_BYTES;
      if (weight > FONT_BYTES) throw new Error("font exceeds the 32 MiB cache budget");
      face = await loadTypeface(data, { cacheBytes: RUN_BYTES });
      layoutParagraph ??= (await import("./paragraph.mjs")).layoutParagraph;
      while (fonts.size >= MAX_FONTS || bytes + weight > FONT_BYTES) {
        const [key, entry] = fonts.entries().next().value;
        fonts.delete(key);
        bytes -= entry.bytes;
        entry.face.dispose();
      }
      fonts.set(id, { face, bytes: weight });
      bytes += weight;
      return face;
    } catch (error) {
      face?.dispose();
      throw new Error(`typography: font asset ${id}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  };
  return {
    font,
    /** Fonts are read before a layout: Yoga asks for a text's size in the middle of its work and cannot wait. */
    async preload(ids) {
      const unique = [...new Set(ids)];
      if (unique.length > MAX_FONTS) throw new Error(`typography: a prepared layout supports at most ${MAX_FONTS} font assets; got ${unique.length}`);
      for (const id of unique) await font(id);
      for (const id of unique) if (!fonts.has(id)) throw new Error(`typography: font asset ${id} was evicted before the prepared layout could measure it`);
    },
    /** `use(face, layoutParagraph)` with the fonts of a text read before. `type`: the text's typography, or a
     *  font's id; with a `fallback` list the face is all of them together (fallback.mjs). */
    prepared(type, use) {
      const ids = typeof type === "string" ? [type] : [type.fontAssetId, ...(type.fallback ?? [])], faces = ids.map(touch);
      const missing = ids.find((_, i) => !faces[i]);
      if (missing !== undefined || !layoutParagraph) throw new Error(`typography: font asset ${missing ?? ids[0]} is not prepared`);
      const key = ids.join(" ");
      if (faces.length > 1 && joined.get(key)?.faces.every((face, i) => face === faces[i]) !== true) joined.set(key, { faces, face: withFallback(faces) });
      return use(faces.length > 1 ? joined.get(key).face : faces[0], layoutParagraph);
    },
    /** The box of a text no wider than `maxWidth`: `width` and `height` of its lines, and for a bent text how
     *  far its glyphs go out of them (`offsetX`, `offsetY`). */
    measure(spec, maxWidth) {
      if (!Number.isFinite(spec.letterSpacing)) throw new Error("typography: letterSpacing must be finite");
      const drawProgress = spec.drawProgress ?? 1;
      if (!Number.isFinite(drawProgress) || drawProgress < 0 || drawProgress > 1) throw new Error("typography: drawProgress must be 0..1");
      const requested = Number.isFinite(maxWidth) ? maxWidth : Number.MAX_VALUE;
      if (!(requested > 0)) throw new Error(`typography: width must be positive and finite; got ${maxWidth}`);
      return this.prepared(spec, (face, paragraph) => {
        const layout = shapedParagraph(face, spec, requested, paragraph), contentWidth = Number.isFinite(maxWidth) ? maxWidth : layout.width;
        const plain = { width: layout.width, height: layout.height, contentWidth, offsetX: 0, offsetY: 0, lineCount: layout.lines.length, lines: layout.lines.map((line) => spec.text.slice(line.start, line.end)) };
        const ink = spec.bend ? bentInk(layout, contentWidth, spec.align, spec.bend) : null;
        if (!ink) return plain;
        const left = Math.min(0, ink.x), top = Math.min(0, ink.y), right = Math.max(contentWidth, ink.x + ink.width), bottom = Math.max(layout.height, ink.y + ink.height);
        return { ...plain, width: right - left, height: bottom - top, offsetX: -left, offsetY: -top };
      });
    },
    dispose() {
      for (const { face } of fonts.values()) face.dispose();
      fonts.clear();
      bytes = 0;
    },
  };
}

/** What a layout asks of the project: the size of a picture and the box of a text. A text is measured with the
 *  font file it names (`typography`), as it will be drawn; a text named by a family alone by a canvas, which
 *  `context()` gives (plaintext.mjs). */
export function layoutEnv(doc, fonts, context) {
  return {
    intrinsicSize(assetId) {
      const asset = doc.assets.find((a) => a.id === assetId);
      return asset && asset.width && asset.height ? { width: asset.width, height: asset.height } : null;
    },
    measureText(spec, maxWidth) {
      if (!spec.typography) return measurePlain(context(), spec, maxWidth);
      const measured = fonts.measure({ ...spec.typography, text: spec.text, fontSize: spec.fontSize, letterSpacing: spec.letterSpacing, lineHeight: spec.lineHeight, align: spec.align }, maxWidth);
      return { lines: measured.lines, width: measured.width, height: measured.height, typography: { contentWidth: measured.contentWidth, offsetX: measured.offsetX, offsetY: measured.offsetY } };
    },
  };
}
