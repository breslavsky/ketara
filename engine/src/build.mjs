// `build <script>`: a film script is imported and called with the builders of nodes and `project()`. A builder only
// says what a node is; nothing is checked until the node is composed.
import { readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { checkOptions, createProject } from "./project.mjs";

const node = (kind) => (options, children) => ({ kind, ...options, ...(children === undefined ? {} : { children }) });
const builders = {
  text: (content, options = {}) => ({ kind: "text", text: content, ...options }),
  rect: node("rect"), media: node("media"), adjustment: node("adjustment"), path: node("path"),
  column: (options, children) => ({ kind: "column", ...options, children }), row: (options, children) => ({ kind: "row", ...options, children }),
  group: (options, children) => ({ kind: "group", ...options, children }), frame: (options, children = []) => ({ kind: "frame", ...options, children }),
  sequence: (options, children) => ({ kind: "sequence", ...options, children }),
};

// ---- icons: the lucide set (ISC) as stroked paths, scaled from its 24 px grid

let catalog = null;
function icons() {
  return (catalog ??= JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "icons", "lucide.json"), "utf8")));
}
function closest(names, query, limit = 8) {
  const q = query.toLowerCase(), tokens = q.split(/[^a-z0-9]+/).filter(Boolean);
  const shared = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; };
  return names.map((name) => {
    let score = name === q ? 100 : name.includes(q) ? 50 : tokens.filter((t) => name.includes(t)).length * 10;
    if (shared(name, q) >= 3) score = Math.max(score, shared(name, q));
    return { name, score };
  }).filter((s) => s.score > 0).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, limit).map((s) => s.name);
}
function scaled(d, k) {
  if (k === 1) return d;
  return d.replace(/-?\d+(?:\.\d+)?/g, (n) => { const rounded = Math.round(Number(n) * k * 1e3) / 1e3; return String(Object.is(rounded, -0) ? 0 : rounded); });
}
function icon(name, options = {}) {
  const set = icons(), d = set.icons[name];
  if (!d) {
    const near = closest(Object.keys(set.icons), name);
    throw new Error(`icon "${name}" is not in the ${set.source} catalog` + (near.length > 0 ? ` — closest: ${near.join(", ")}` : ""));
  }
  const { size = 48, color = "#ffffff", strokeWidth = 2, x, y, ...rest } = options;
  if (!Number.isFinite(size) || size <= 0) throw new Error(`icon "${name}": size must be a positive number`);
  const k = size / set.viewBox;
  return { kind: "path", name: options.name ?? `icon-${name}`, d: scaled(d, k), width: size, height: size, fill: null, stroke: { color, width: strokeWidth * k, cap: "round" },
    ...(x !== undefined ? { x } : {}), ...(y !== undefined ? { y } : {}), ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)) };
}

function importFailure(script, error) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("Cannot find module") || message.includes("ERR_MODULE_NOT_FOUND")) return `${script} could not be loaded: ${message}`;
  return `${script} failed to load: ${message}`;
}

export async function build(script, log = console.log) {
  const module = await import(pathToFileURL(resolve(script)).href).catch((error) => { throw new Error(importFailure(script, error), { cause: error }); });
  if (typeof module.default !== "function") throw new Error(`${script} must export a default function: export default async ({ project }) => { ... }`);
  const created = [], pending = [];
  try {
    await module.default({ ...builders, icon,
      project(options = {}) {
        checkOptions(options);
        const scriptDir = dirname(resolve(script)), dir = !options.dir ? scriptDir : isAbsolute(options.dir) ? options.dir : join(scriptDir, options.dir);
        const promise = createProject(dir, options, log).then((project) => (created.push(project), project));
        pending.push(promise);
        // `project()` is async: a method called on the promise would be a silent nothing, so it is said.
        for (const method of ["add", "cut", "compose", "duration", "frame", "render", "read"])
          promise[method] = () => { throw new Error(`p.${method}(...) was called on a promise — project() is async. Write: const p = await project({ ... })`); };
        return promise;
      } });
  } finally {
    await Promise.allSettled(pending);
  }
  if (created.length === 0) throw new Error(`${script} ran but never called project(). An edit starts with: const p = await project({ ... })`);
  for (const project of created) await project.read();
}
