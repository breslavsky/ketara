// A text's `typography` as a layout reads it: the font asset it is shaped with, the font's axes and features, the
// script, language and direction, a bend along a wave. Said in the layout's own words, by the place of the text.
const TAG = /^[\x20-\x7e]{4}$/;
const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/** The fields of a text clip its measurement reads. */
export const TEXT_FIELDS = ["text", "fontFamily", "fontSize", "fontWeight", "italic", "letterSpacing", "lineHeight", "align"];

function refuse(where, field, expected) {
  throw new Error(`typography: text clip "${where}" ${field} ${expected}`);
}
function finite(where, field, value) {
  if (typeof value !== "number" || !Number.isFinite(value)) refuse(where, field, "must be finite");
  return value;
}
function tagged(where, field, value) {
  if (!isRecord(value)) refuse(where, field, "must be an object");
  const out = {};
  for (const [tag, raw] of Object.entries(value)) {
    const path = `${field}.${tag}`;
    if (!TAG.test(tag)) refuse(where, path, "must use a four-character OpenType tag");
    if (field === "features") {
      if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw > 4294967295) refuse(where, path, "must be an unsigned integer");
      out[tag] = raw;
    } else out[tag] = finite(where, path, raw);
  }
  return out;
}
function bendOf(where, value) {
  if (!isRecord(value)) refuse(where, "bend", "must be an object or null");
  const bend = { amplitude: finite(where, "bend.amplitude", value.amplitude), wavelength: finite(where, "bend.wavelength", value.wavelength),
    phase: finite(where, "bend.phase", value.phase), stretch: finite(where, "bend.stretch", value.stretch) };
  if (bend.wavelength <= 0) refuse(where, "bend.wavelength", "must be positive");
  if (bend.stretch <= 0) refuse(where, "bend.stretch", "must be positive");
  return bend;
}

export function normalizeTypography(value, where) {
  if (value === null) return null;
  if (!isRecord(value)) refuse(where, "typography", "must be an object or null");
  if (typeof value.fontAssetId !== "string" || value.fontAssetId.trim() === "") refuse(where, "fontAssetId", "must be a nonempty string");
  const out = { fontAssetId: value.fontAssetId };
  if (value.axes !== undefined) out.axes = tagged(where, "axes", value.axes);
  if (value.features !== undefined) out.features = tagged(where, "features", value.features);
  if (value.script !== undefined) {
    if (typeof value.script !== "string" || !/^[A-Za-z]{4}$/.test(value.script)) refuse(where, "script", "must be an ISO 15924 tag");
    out.script = value.script;
  }
  if (value.language !== undefined) {
    if (typeof value.language !== "string" || value.language.trim() === "") refuse(where, "language", "must be a nonempty string");
    out.language = value.language;
  }
  if (value.direction !== undefined) {
    if (value.direction !== "ltr" && value.direction !== "rtl") refuse(where, "direction", "must be ltr or rtl");
    out.direction = value.direction;
  }
  if (value.fallback !== undefined) {
    if (!Array.isArray(value.fallback) || value.fallback.some((id) => typeof id !== "string" || id.trim() === "")) refuse(where, "fallback", "must be a list of font asset ids");
    out.fallback = [...value.fallback];
  }
  if (value.bend !== undefined) out.bend = value.bend === null ? null : bendOf(where, value.bend);
  if (value.drawProgress !== undefined) out.drawProgress = Math.min(Math.max(finite(where, "drawProgress", value.drawProgress), 0), 1);
  return out;
}
