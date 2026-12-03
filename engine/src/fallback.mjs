// A text set in more than one font: every character is drawn by the first font of the text's list that has it
// (`typography.fontAssetId`, then `typography.fallback` in order), so a Latin name in an Arabic line, or a sign
// the main font lacks, needs no splitting by whoever writes the film. A run of a line is cut into stretches by
// font; marks and joiners stay with the letter they belong to, and spaces with the stretch before them. Each
// stretch is shaped by its own font and the stretches are laid in the order they are read, or from the right
// in a right-to-left run. The idea of the split is ultrafast's (crates/ultrafast-geom, see ../SOURCE.json).
const graphemes = new Intl.Segmenter("und", { granularity: "grapheme" });
const FOLLOWS = /^[\p{M}‌‍︀-️]$/u, NEUTRAL = /^[\p{Zs}\p{Cc}]$/u;

/** Which of `faces` draws a grapheme: the first that has all its letters; -1 when none has. */
function faceFor(faces, grapheme) {
  const letters = [...grapheme].filter((char) => !FOLLOWS.test(char)).map((char) => char.codePointAt(0));
  return faces.findIndex((face) => letters.every((point) => face.covers(point)));
}
/** A glyph outline of one font in the units of another: every number of its path scaled. */
const rescaled = (path, k) => (k === 1 || !path ? path : path.replace(/-?\d+(?:\.\d+)?/g, (n) => String(Math.round(Number(n) * k * 1e3) / 1e3)));

/** `faces`: typefaces (typeface.mjs), the main one first. Gives a typeface that shapes with all of them. */
export function withFallback(faces) {
  const [main] = faces, paths = new Map();
  // an axis is set on the fonts that have it: a weight asked of the text is the weight of every font with a weight axis
  const own = (face, opts) => ({ ...opts, axes: opts.axes && Object.fromEntries(Object.entries(opts.axes).filter(([tag]) => face.axes.some((axis) => axis.tag === tag))) });
  return {
    family: main.family, upem: main.upem, mixed: true,
    axes: Object.freeze([...new Map(faces.flatMap((face) => face.axes).reverse().map((axis) => [axis.tag, axis])).values()]),
    covers: (point) => faces.some((face) => face.covers(point)),
    dispose() {},      // the faces are their owners' to close
    shapeRun(text, opts) {
      const start = opts.range?.start ?? 0, end = opts.range?.end ?? text.length;
      if (start === end) return main.shapeRun(text, own(main, opts));
      // the stretches of the run, each with the font that draws it
      const stretches = [];
      for (const { segment, index } of graphemes.segment(text.slice(start, end))) {
        const last = stretches.at(-1);
        let face = NEUTRAL.test(segment) && last ? last.face : faceFor(faces, segment);
        if (face < 0) face = 0;       // nobody has it: the main font says so, by the character's place
        if (last && last.face === face) last.end = start + index + segment.length;
        else stretches.push({ face, start: start + index, end: start + index + segment.length });
      }
      const glyphs = [];
      let pen = 0, left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const stretch of opts.direction === "rtl" ? [...stretches].reverse() : stretches) {
        const face = faces[stretch.face];
        // a font of the list is shaped by its own script: HarfBuzz reads it from the letters
        const run = face.shapeRun(text, { ...own(face, opts), range: { start: stretch.start, end: stretch.end }, ...(stretch.face === 0 ? {} : { script: undefined }) });
        const k = main.upem / face.upem;
        for (const glyph of run.glyphs) {
          const key = `${stretch.face}:${glyph.id}`;
          if (!paths.has(key)) paths.set(key, rescaled(glyph.path, k));
          glyphs.push({ ...glyph, x: glyph.x + pen, path: paths.get(key) });
        }
        if (run.glyphs.some((glyph) => glyph.path)) {
          left = Math.min(left, pen + run.ink.left);
          top = Math.min(top, run.ink.top);
          right = Math.max(right, pen + run.ink.right);
          bottom = Math.max(bottom, run.ink.bottom);
        }
        pen += run.advance;
      }
      const metrics = main.shapeRun("", { ...own(main, opts), range: undefined });
      return { text, glyphs, advance: pen, ascent: metrics.ascent, descent: metrics.descent, lineGap: metrics.lineGap, scale: metrics.scale,
        ink: Number.isFinite(left) ? { left, top, right, bottom } : { left: 0, top: 0, right: 0, bottom: 0 } };
    },
  };
}
