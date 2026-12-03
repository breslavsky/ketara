// A font file as something that shapes text: HarfBuzz (harfbuzzjs, MIT) over the file's bytes, a WOFF2 file
// unpacked first (wawoff2, MIT). `shapeRun` gives the glyphs of one run of one direction with their places in
// pixels, each glyph knowing which characters of the text it stands for; a character the font has no glyph for
// refuses the text by its place and code. Runs are kept by their text and settings, up to a budget of bytes.
const DEFAULT_CACHE_BYTES = 2 * 1024 * 1024;
const TAG = /^[\x20-\x7e]{4}$/;

let libraries = null;
/** The open libraries, loaded on the first text: a film without text never pays for them. */
export function typography() {
  return (libraries ??= (async () => {
    try {
      const [hb, woff2] = await Promise.all([import("harfbuzzjs"), import("wawoff2/decompress.js")]);
      return { hb, decompress: woff2.default };
    } catch (error) {
      throw new Error(`typography: the engine's libraries are not installed (npm ci in the engine's folder): ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  })());
}

/** The settings a run was shaped with, as the key it is kept by; what is wrong in them is said here. */
function settings(options, axes) {
  if (!Number.isFinite(options.size) || options.size <= 0) throw new Error("typography: size must be positive and finite");
  for (const [tag, value] of Object.entries(options.axes ?? {})) {
    const axis = axes.find((a) => a.tag === tag);
    if (!axis) throw new Error(`typography: unknown axis ${tag}; available: ${axes.map((a) => a.tag).join(", ") || "none"}`);
    if (!Number.isFinite(value) || value < axis.min || value > axis.max) throw new Error(`typography: ${tag} must be ${axis.min}..${axis.max}, got ${value}`);
  }
  for (const [tag, value] of Object.entries(options.features ?? {}))
    if (!TAG.test(tag) || !Number.isInteger(value) || value < 0 || value > 4294967295) throw new Error(`typography: feature ${tag} needs a four-character tag and an unsigned integer value`);
  if (options.direction !== undefined && options.direction !== "ltr" && options.direction !== "rtl") throw new Error("typography: direction must be ltr or rtl");
  if (options.script !== undefined && !/^[A-Za-z]{4}$/.test(options.script)) throw new Error("typography: script must be an ISO 15924 tag");
  return JSON.stringify([options.size, options.direction, options.script, options.language, options.range,
    axes.map((a) => [a.tag, options.axes?.[a.tag] ?? a.default]), Object.entries(options.features ?? {}).sort(([a], [b]) => a.localeCompare(b))]);
}

/** A font's own tables, whatever it was packed as. */
async function sfnt(bytes, decompress) {
  const magic = Array.from(bytes.subarray(0, 4), (b) => String.fromCharCode(b)).join("");
  if (magic === "wOF2") {
    try {
      return await decompress(bytes);
    } catch {
      throw new Error("typography: invalid WOFF2 font");
    }
  }
  if (magic === "\0\x01\0\0" || magic === "OTTO" || magic === "true" || magic === "ttcf") return bytes;
  throw new Error("typography: unsupported or corrupt font; supply TTF, OTF, TTC or WOFF2 bytes");
}

export async function loadTypeface(bytes, options = {}) {
  const limit = options.cacheBytes ?? DEFAULT_CACHE_BYTES;
  if (!Number.isInteger(limit) || limit < 0) throw new Error("typography: cacheBytes must be a non-negative integer");
  const { hb, decompress } = await typography();
  let face = new hb.Face(new hb.Blob(await sfnt(bytes, decompress)));
  if (!face.referenceTable("head") || !face.referenceTable("cmap")) throw new Error("typography: font has no usable head/cmap tables");
  const family = face.getName(1, "en") || "unnamed font";
  const axes = Object.freeze(Object.values(face.getAxisInfos()).map((a) => Object.freeze({ tag: a.tag, min: a.min, default: a.default, max: a.max })).sort((a, b) => a.tag.localeCompare(b.tag)));
  const upem = face.upem;
  let font = new hb.Font(face), buffer = new hb.Buffer();
  font.setScale(upem, upem);
  const cache = new Map(), unicodes = new Set(face.collectUnicodes());
  let used = 0;
  return {
    family,
    axes,
    upem,
    /** Whether the font has a glyph for a character. */
    covers: (point) => unicodes.has(point),
    dispose() {
      cache.clear();
      used = 0;
      buffer = font = face = null;
    },
    shapeRun(text, opts) {
      if (!font || !buffer || !face) throw new Error(`typography: ${family} is disposed`);
      const start = opts.range?.start ?? 0, end = opts.range?.end ?? text.length;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > text.length) throw new Error("typography: range must lie within the source text");
      for (const boundary of [start, end]) {
        const code = text.charCodeAt(boundary);
        if (code >= 0xdc00 && code <= 0xdfff) throw new Error("typography: range cannot split a surrogate pair");
      }
      const key = `${settings(opts, axes)}:${text}`, found = cache.get(key);
      if (found) {
        cache.delete(key);
        cache.set(key, found);
        return found.run;
      }
      font.setVariations(axes.map((a) => new hb.Variation(a.tag, opts.axes?.[a.tag] ?? a.default)));
      buffer.reset();
      buffer.addText(text, start, end - start);
      buffer.setFlags((start === 0 ? hb.BufferFlag.BOT : 0) | (end === text.length ? hb.BufferFlag.EOT : 0));
      buffer.setClusterLevel(hb.ClusterLevel.MONOTONE_GRAPHEMES);
      if (opts.direction) buffer.setDirection(opts.direction === "rtl" ? hb.Direction.RTL : hb.Direction.LTR);
      if (opts.script) buffer.setScript(opts.script);
      buffer.setLanguage(opts.language ?? "und");
      buffer.guessSegmentProperties();
      hb.shape(font, buffer, Object.entries(opts.features ?? {}).map(([tag, value]) => new hb.Feature(tag, value)));
      const infos = buffer.getGlyphInfos(), positions = buffer.getGlyphPositions();
      // a glyph stands for the characters from its cluster to the next one's
      const boundaries = [...new Set([...infos.map((g) => g.cluster), end])].sort((a, b) => a - b);
      const ends = new Map(boundaries.slice(0, -1).map((from, i) => [from, boundaries[i + 1]]));
      const scale = opts.size / upem, outlines = new Map(), glyphs = [];
      let pen = 0, left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const [i, info] of infos.entries()) {
        if (info.codepoint === 0) {
          const point = text.codePointAt(info.cluster)?.toString(16).toUpperCase().padStart(4, "0");
          throw new Error(`typography: ${family} missing glyph at UTF-16 ${info.cluster} (U+${point}); provide a covering font`);
        }
        const pos = positions[i], x = pen + pos.xOffset * scale, y = -pos.yOffset * scale;
        const path = outlines.get(info.codepoint) ?? font.glyphToPath(info.codepoint);
        outlines.set(info.codepoint, path);
        const ext = font.glyphExtents(info.codepoint);
        if (ext && path) {
          left = Math.min(left, x + ext.xBearing * scale);
          top = Math.min(top, y - ext.yBearing * scale);
          right = Math.max(right, x + (ext.xBearing + ext.width) * scale);
          bottom = Math.max(bottom, y - (ext.yBearing + ext.height) * scale);
        }
        glyphs.push(Object.freeze({ id: info.codepoint, start: info.cluster, end: ends.get(info.cluster) ?? end, x, y, advance: pos.xAdvance * scale,
          unsafeToBreak: Boolean(info.flags & hb.GlyphFlag.UNSAFE_TO_BREAK), path }));
        pen += pos.xAdvance * scale;
      }
      const metrics = font.hExtents();
      const ink = Object.freeze(Number.isFinite(left) ? { left, top, right, bottom } : { left: 0, top: 0, right: 0, bottom: 0 });
      const run = Object.freeze({ text, glyphs: Object.freeze(glyphs), advance: pen, ascent: metrics.ascender * scale, descent: -metrics.descender * scale, lineGap: metrics.lineGap * scale, ink, scale });
      const weight = 256 + key.length * 2 + glyphs.reduce((n, g) => n + 128 + g.path.length * 2, 0);
      if (weight <= limit) {
        while (used + weight > limit) {
          const first = cache.entries().next().value;
          if (!first) break;
          cache.delete(first[0]);
          used -= first[1].bytes;
        }
        cache.set(key, { run, bytes: weight });
        used += weight;
      }
      return run;
    },
  };
}
