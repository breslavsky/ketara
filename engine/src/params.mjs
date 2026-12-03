// Checks of what a film script hands over. A refusal names the call, the field, what was expected and what came,
// so the agent that wrote the film can mend it from the message alone.
export const createId = () => globalThis.crypto.randomUUID();
export const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

export function show(value) {
  if (value === undefined) return "nothing";
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `an array of ${value.length}`;
  if (typeof value === "object") return "an object";
  return String(value);
}

export const bad = (verb, field, expected, got) => new Error(`${verb}: "${field}" ${expected} — got ${show(got)}`);
const absent = (value) => value === undefined || value === null;

export function finite(verb, params, field) {
  const value = params[field];
  if (typeof value !== "number" || !Number.isFinite(value)) throw bad(verb, field, "must be a finite number", value);
  return value;
}
export function requireString(verb, params, field) {
  const value = params[field];
  if (typeof value !== "string" || value === "") throw bad(verb, field, "must be a non-empty string", value);
  return value;
}
export const optionalString = (verb, params, field) => (absent(params[field]) ? null : requireString(verb, params, field));
export function seconds(verb, params, field, fallback) {
  if (fallback !== undefined && absent(params[field])) return fallback;
  const value = finite(verb, params, field);
  if (value < 0) throw bad(verb, field, "must be >= 0 seconds", params[field]);
  return value;
}
export function positiveSeconds(verb, params, field) {
  const value = finite(verb, params, field);
  if (!(value > 0)) throw bad(verb, field, "must be > 0 seconds", params[field]);
  return value;
}
export const optionalPositiveSeconds = (verb, params, field) => (absent(params[field]) ? null : positiveSeconds(verb, params, field));
export const number = (verb, params, field, fallback) => (fallback !== undefined && absent(params[field]) ? fallback : finite(verb, params, field));
export function oneOf(verb, params, field, allowed, fallback) {
  const value = params[field];
  if (absent(value)) return fallback;
  if (!allowed.includes(value)) throw bad(verb, field, `must be one of ${allowed.join(" | ")}`, value);
  return value;
}
export function index(verb, params, field) {
  const value = finite(verb, params, field);
  if (!Number.isInteger(value) || value < 0) throw bad(verb, field, "must be an integer >= 0", params[field]);
  return value;
}
