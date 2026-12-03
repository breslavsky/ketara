// Flex layout (Yoga, MIT), in two places.
//
// Before a compose call: `row` and `column` nodes are replaced by nodes with places and sizes (`lowerLayout`). A
// container becomes a group only when it has a name, an animation or a time of its own; a text is measured as it
// will be drawn and takes the lines the measurement broke it into.
//
// After every change of the document: frames that lay their children out (`autoLayout` on a group clip) get their
// sizes and their children's places (`reflow`). A child fills, hugs or keeps its size (`layoutSizing`); a picture
// fitted into its slot (`layoutFit`) keeps its proportions.
//
// The subset is small and said aloud: flex only, no grid but `columns`, no absolute places inside a container, no
// percentages, no min or max. A property that is not here is refused by its name.
import { TEXT_FIELDS, normalizeTypography } from "./typography.mjs";

const ALIGN = ["start", "center", "end", "stretch"], JUSTIFY = ["start", "center", "end", "space-between", "space-around", "space-evenly"];
const UNSUPPORTED = new Map([
  ["display", "there is only flex here -- use <column> or <row>"],
  ["position", "a layout container places its children; put absolute boxes outside it"],
  ["flexWrap", "write wrap: true"],
  ["aspectRatio", "give the box a width and let a picture's height follow from it"],
  ["minWidth", "min and max constraints are not supported"], ["maxWidth", "min and max constraints are not supported"],
  ["minHeight", "min and max constraints are not supported"], ["maxHeight", "min and max constraints are not supported"],
  ["grid", "write columns: N on a row"],
  ["opacity", "a container has none -- put it on the children, or animate the group"],
]);
const CONTAINER_KEYS = new Set(["kind", "name", "children", "x", "y", "width", "height", "gap", "rowGap", "wrap", "columns", "padding", "align", "justify", "alignSelf", "color", "fill",
  "radius", "animate", "grow", "shrink", "basis", "marginTop", "marginRight", "marginBottom", "marginLeft", "at", "duration"]);
const LEAVES = new Set(["text", "rect", "media", "path"]);
const CHILD_KEYS = ["grow", "shrink", "basis", "alignSelf", "marginTop", "marginRight", "marginBottom", "marginLeft"];

export class LayoutError extends Error {}

const isContainer = (node) => node.kind === "column" || node.kind === "row";
const isNumber = (value) => typeof value === "number" && Number.isFinite(value);
/** Whether there is a row or a column anywhere in the tree: a film without one never loads Yoga. */
export const needsLayout = (nodes) => nodes.some((node) => node && (isContainer(node) || (Array.isArray(node.children) && needsLayout(node.children))));

function reject(where, message) {
  throw new LayoutError(`${where}: ${message}`);
}
function num(node, key, where) {
  const raw = node[key];
  if (raw === undefined || raw === null) return undefined;
  if (!isNumber(raw)) reject(where, `"${key}" must be a number of pixels -- got ${JSON.stringify(raw)}`);
  return raw;
}
function choice(node, key, allowed, where) {
  const raw = node[key];
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "string" || !allowed.includes(raw)) reject(where, `"${key}" must be one of ${allowed.join(", ")} -- got ${JSON.stringify(raw)}`);
  return raw;
}
function paddingOf(node, where) {
  const raw = node.padding;
  if (raw === undefined || raw === null) return { top: 0, right: 0, bottom: 0, left: 0 };
  if (isNumber(raw)) return { top: raw, right: raw, bottom: raw, left: raw };
  if (typeof raw === "object") {
    const side = (key) => {
      if (raw[key] === undefined) return 0;
      if (!isNumber(raw[key])) reject(where, `padding.${key} must be a number of pixels`);
      return raw[key];
    };
    return { top: side("top"), right: side("right"), bottom: side("bottom"), left: side("left") };
  }
  return reject(where, "padding must be a number or {top,right,bottom,left}");
}
/** What of a text node its measurement needs. */
export function textSpecOf(node, where) {
  const text = node.text ?? node.content;
  if (typeof text !== "string") reject(where, "a <text> in a layout needs its text");
  const typography = node.typography === undefined ? undefined : normalizeTypography(node.typography, where);
  const align = node.align === undefined ? "left" : node.align;
  if (align !== "left" && align !== "center" && align !== "right") reject(where, `"align" must be one of left, center, right -- got ${JSON.stringify(align)}`);
  return { text, fontFamily: typeof node.fontFamily === "string" ? node.fontFamily : "Inter", fontSize: num(node, "fontSize", where) ?? 48, fontWeight: num(node, "fontWeight", where) ?? 400,
    italic: node.italic === true, letterSpacing: num(node, "letterSpacing", where) ?? 0, lineHeight: num(node, "lineHeight", where) ?? 1.2, align, typography };
}

let engine = null;
/** Yoga, with whole pixels left alone: a box is where the numbers put it. */
export function loadYoga() {
  return (engine ??= (async () => {
    let yoga;
    try {
      yoga = (await import("yoga-layout")).default;
    } catch (error) {
      throw new Error(`layout: the engine's libraries are not installed (npm ci in the engine's folder): ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
    const config = yoga.Config.create();
    config.setPointScaleFactor(0);
    return Object.assign(Object.create(yoga), { Node: { create: () => yoga.Node.create(config) } });
  })());
}

const alignOf = (yoga, value) => ({ start: yoga.ALIGN_FLEX_START, center: yoga.ALIGN_CENTER, end: yoga.ALIGN_FLEX_END, stretch: yoga.ALIGN_STRETCH })[value];
const justifyOf = (yoga, value) => ({ start: yoga.JUSTIFY_FLEX_START, center: yoga.JUSTIFY_CENTER, end: yoga.JUSTIFY_FLEX_END, "space-between": yoga.JUSTIFY_SPACE_BETWEEN,
  "space-around": yoga.JUSTIFY_SPACE_AROUND, "space-evenly": yoga.JUSTIFY_SPACE_EVENLY })[value];

function build(raw, where, yoga, env, options) {
  const node = yoga.Node.create();
  try {
    return configure(raw, where, yoga, env, node, options);
  } catch (error) {
    node.freeRecursive();
    throw error;
  }
}
function configure(raw, where, yoga, env, node, options) {
  const kind = typeof raw.kind === "string" ? raw.kind : "";
  const grow = num(raw, "grow", where), shrink = num(raw, "shrink", where), basis = num(raw, "basis", where), alignSelf = choice(raw, "alignSelf", ALIGN, where);
  if (grow !== undefined) node.setFlexGrow(grow);
  if (shrink !== undefined) node.setFlexShrink(shrink);
  if (basis !== undefined) node.setFlexBasis(basis);
  if (alignSelf) node.setAlignSelf(alignOf(yoga, alignSelf));
  for (const [key, edge] of [["marginTop", yoga.EDGE_TOP], ["marginRight", yoga.EDGE_RIGHT], ["marginBottom", yoga.EDGE_BOTTOM], ["marginLeft", yoga.EDGE_LEFT]]) {
    const value = num(raw, key, where);
    if (value !== undefined) node.setMargin(edge, value);
  }
  const width = num(raw, "width", where), height = num(raw, "height", where);
  if (isContainer(raw)) {
    for (const key of Object.keys(raw)) {
      if (key === "__origin") continue;
      if (UNSUPPORTED.has(key)) reject(where, `"${key}" is not part of this layout -- ${UNSUPPORTED.get(key)}`);
      if (!CONTAINER_KEYS.has(key)) reject(where, `"${key}" is not a layout property. A <${raw.kind}> takes ${[...CONTAINER_KEYS].filter((k) => k !== "kind" && k !== "children").sort().join(", ")}`);
    }
    node.setFlexDirection(kind === "row" ? yoga.FLEX_DIRECTION_ROW : yoga.FLEX_DIRECTION_COLUMN);
    node.setWidth(width);
    node.setHeight(height);
    const gap = num(raw, "gap", where), rowGap = num(raw, "rowGap", where), columns = num(raw, "columns", where);
    if (gap !== undefined) node.setGap(yoga.GUTTER_ALL, gap);
    if (rowGap !== undefined) node.setGap(kind === "row" ? yoga.GUTTER_ROW : yoga.GUTTER_COLUMN, rowGap);
    if (columns !== undefined && (!Number.isInteger(columns) || columns < 1)) reject(where, `"columns" must be a positive integer`);
    if (columns !== undefined && kind !== "row") reject(where, `"columns" needs a <row>`);
    if (raw.wrap !== undefined && raw.wrap !== true && raw.wrap !== false) reject(where, `"wrap" must be true or false`);
    if (raw.wrap === true || columns !== undefined) {
      node.setFlexWrap(yoga.WRAP_WRAP);
      node.setAlignContent(yoga.ALIGN_FLEX_START);
    }
    const pad = paddingOf(raw, where);
    node.setPadding(yoga.EDGE_TOP, pad.top);
    node.setPadding(yoga.EDGE_RIGHT, pad.right);
    node.setPadding(yoga.EDGE_BOTTOM, pad.bottom);
    node.setPadding(yoga.EDGE_LEFT, pad.left);
    const align = choice(raw, "align", ALIGN, where), justify = choice(raw, "justify", JUSTIFY, where);
    if (align) node.setAlignItems(alignOf(yoga, align));
    if (justify) node.setJustifyContent(justifyOf(yoga, justify));
    const kids = Array.isArray(raw.children) ? raw.children : [];
    if (kids.length === 0 && !options.allowEmpty) reject(where, `an empty <${kind}> lays out nothing`);
    const outer = width ?? options.availableWidth;
    let cell;      // a grid's cell: the width shared out, a hair under so that `columns` of them always fit a row
    if (columns !== undefined) {
      if (outer === undefined) reject(where, `a grid (columns: ${columns}) needs a width it can divide -- give the row a width, or fill a sized parent`);
      cell = Math.floor(((outer - pad.left - pad.right - (gap ?? 0) * (columns - 1)) / columns) * 100) / 100 - 0.01;
      if (!(cell > 0)) reject(where, `columns: ${columns} leaves no room for a cell at width ${outer}`);
    }
    const childOptions = { ...options, availableWidth: cell !== undefined ? cell : kind === "column" && outer !== undefined ? outer - pad.left - pad.right : undefined };
    return { raw, node, kind, children: kids.map((kid, i) => {
      const { basis: _basis, ...rest } = kid;
      const built = build(cell === undefined ? kid : { ...rest, width: cell, grow: 0, shrink: 0 }, `${where} > child ${i}`, yoga, env, childOptions);
      node.insertChild(built.node, node.getChildCount());
      return built;
    }) };
  }
  if (!LEAVES.has(kind)) reject(where, `a <${kind || "node"}> cannot be laid out. Inside a <column> or <row> put text, rect, media, path, or another column or row`);
  if (kind === "text") {
    const spec = textSpecOf(raw, where), scale = options.textScale?.(raw) ?? { x: 1, y: 1 };
    if (!(scale.x > 0) || !Number.isFinite(scale.x) || !(scale.y > 0) || !Number.isFinite(scale.y)) reject(where, "text measurement scale must contain finite positive x and y values");
    const measure = (maxWidth) => {
      const metrics = env.measureText(spec, Number.isFinite(maxWidth) ? maxWidth / scale.x : maxWidth);
      const scaled = { lines: metrics.lines, width: metrics.width * scale.x, height: metrics.height * scale.y };
      if (!metrics.typography) return scaled;
      return { ...scaled, typography: { contentWidth: metrics.typography.contentWidth * scale.x, offsetX: metrics.typography.offsetX * scale.x, offsetY: metrics.typography.offsetY * scale.y } };
    };
    const measurements = [];
    node.setWidth(width);
    node.setHeight(height);
    node.setMeasureFunc((available, widthMode) => {
      const metrics = measure(widthMode === yoga.MEASURE_MODE_UNDEFINED ? Number.POSITIVE_INFINITY : available);
      measurements.push(metrics);
      return { width: metrics.width, height: metrics.height };
    });
    return { raw, node, kind, children: [], spec, measure, measurements };
  }
  const flexible = (grow ?? 0) > 0 || raw.alignSelf === "stretch";
  if (kind === "media") {
    const size = typeof raw.assetId === "string" && raw.assetId ? env.intrinsicSize(raw.assetId) : null;
    if (width !== undefined) node.setWidth(width);
    if (height !== undefined) node.setHeight(height);
    if (width === undefined || height === undefined) {
      if (!size || !(size.width > 0) || !(size.height > 0)) reject(where, "this picture has no pixel size, so its height cannot follow from its width -- give it a width and height, or re-import it");
      const aspect = size.width / size.height;
      node.setMeasureFunc((available, widthMode) => {
        const box = widthMode === yoga.MEASURE_MODE_UNDEFINED ? size.width : available;
        return { width: box, height: box / aspect };
      });
    }
    return { raw, node, kind, children: [] };
  }
  if (kind === "path") {
    if ((width === undefined || height === undefined) && !flexible) reject(where, "a <path> in a layout needs its width and height (an icon() already has both)");
  } else {
    if (width === undefined && !flexible) reject(where, "a <rect> in a layout needs a width, or grow");
    if (height === undefined && !flexible) reject(where, "a <rect> in a layout needs a height, or grow");
  }
  if (width !== undefined) node.setWidth(width);
  if (height !== undefined) node.setHeight(height);
  return { raw, node, kind, children: [] };
}

function computedBox(built) {
  const width = built.node.getComputedWidth(), height = built.node.getComputedHeight(), text = built.spec;
  let metrics;
  // a text measured as a shaped paragraph takes the measurement Yoga settled on, the nearest to its final box
  if (text?.typography) metrics = [...(built.measurements ?? [])].sort((a, b) => Math.abs(a.width - width) + Math.abs(a.height - height) - (Math.abs(b.width - width) + Math.abs(b.height - height)))[0] ?? built.measure?.(width);
  else if (text) metrics = built.measure?.(width);
  const box = { raw: built.raw, kind: built.kind, x: built.node.getComputedLeft(), y: built.node.getComputedTop(), width, height, children: built.children.map(computedBox) };
  return text && metrics ? { ...box, text, metrics } : box;
}
/** The boxes of a tree of layout nodes, each in its parent's coordinates. */
export function computeLayoutTree(raw, yoga, env, options = {}) {
  const where = options.where ?? `<${raw.kind ?? "node"}>`;
  const built = build(raw, where, yoga, env, { allowEmpty: options.allowEmpty === true, ...(options.textScale ? { textScale: options.textScale } : {}) });
  try {
    built.node.calculateLayout(num(raw, "width", where), num(raw, "height", where), yoga.DIRECTION_LTR);
    return computedBox(built);
  } finally {
    built.node.freeRecursive();
  }
}

function emit(box, originX, originY, out) {
  const x = originX + box.x, y = originY + box.y, raw = box.raw;
  if (isContainer(raw)) {
    const inner = [];
    if ((raw.fill ?? raw.color) !== undefined) {
      const ground = { kind: "rect", x, y, width: box.width, height: box.height, ...(raw.fill !== undefined ? { fill: raw.fill } : { color: raw.color }) };
      if (raw.radius !== undefined) ground.radius = raw.radius;
      if (raw.__origin !== undefined) ground.__origin = raw.__origin;
      inner.push(ground);
    }
    for (const child of box.children) emit(child, x, y, inner);
    if (raw.animate !== undefined || raw.name !== undefined || raw.at !== undefined) {
      const group = { kind: "group", children: inner };
      for (const key of ["name", "animate", "at", "duration", "__origin"]) if (raw[key] !== undefined) group[key] = raw[key];
      out.push(group);
    } else out.push(...inner);
    return;
  }
  const base = { ...raw };
  for (const key of CHILD_KEYS) delete base[key];
  if (box.kind === "text" && box.text && box.metrics) {
    if (box.text.typography) {
      if (!box.metrics.typography) throw new LayoutError("typography: Yoga produced no prepared paragraph measurement");
      out.push({ ...base, x: x + box.metrics.typography.offsetX, y: y + box.metrics.typography.offsetY, width: box.metrics.typography.contentWidth, text: box.text.text });
    } else out.push({ ...base, x, y, width: box.width, text: box.metrics.lines.join("\n") });
    return;
  }
  out.push({ ...base, x, y, width: box.width, height: box.height });
}
/** Every row and column of the tree replaced by placed nodes. */
export function lowerLayout(nodes, yoga, env) {
  const out = [];
  for (const [index, raw] of nodes.entries()) {
    const where = `<${raw.kind ?? "node"}>[${index}]`;
    if (isContainer(raw)) emit(computeLayoutTree(raw, yoga, env, { where }), num(raw, "x", where) ?? 0, num(raw, "y", where) ?? 0, out);
    else if (Array.isArray(raw.children)) out.push({ ...raw, children: lowerLayout(raw.children, yoga, env) });
    else out.push(raw);
  }
  return out;
}

/** The font assets the texts of a tree are measured with. */
export function fontIds(nodes) {
  const ids = new Set();
  const visit = (node) => {
    if (node.kind === "text") {
      const typography = textSpecOf(node, "layout font preparation").typography;
      if (typography) for (const id of [typography.fontAssetId, ...(typography.fallback ?? [])]) ids.add(id);
    }
    if (Array.isArray(node.children)) for (const child of node.children) visit(child);
  };
  for (const node of nodes) visit(node);
  return [...ids];
}

// ---- frames that lay their children out

const SIZING = ["fixed", "hug", "fill"];

function fail(clip, message) {
  throw new LayoutError(`auto layout: clip "${clip.id}" ${message}`);
}
function nonnegative(clip, field, value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) fail(clip, `${field} must be a finite nonnegative number`);
  return value;
}
function among(clip, field, value, allowed) {
  if (typeof value !== "string" || !allowed.includes(value)) fail(clip, `${field} must be one of ${allowed.join(", ")}`);
  return value;
}
/** Children the layout places; a `layoutAbsolute` child keeps its own place. */
const flowChildren = (group) => group.children.filter((child) => child.layoutAbsolute !== true);
const laysOut = (clip) => clip.kind === "group" && clip.autoLayout != null;

function checkedLayout(group) {
  const layout = group.autoLayout;
  if (!layout || typeof layout !== "object") fail(group, "autoLayout must be an object");
  const padding = layout.padding;
  if (!padding || typeof padding !== "object") fail(group, "autoLayout.padding must be an object");
  const checked = { direction: among(group, "autoLayout.direction", layout.direction, ["row", "column"]), gap: nonnegative(group, "autoLayout.gap", layout.gap),
    padding: { top: nonnegative(group, "autoLayout.padding.top", padding.top), right: nonnegative(group, "autoLayout.padding.right", padding.right),
      bottom: nonnegative(group, "autoLayout.padding.bottom", padding.bottom), left: nonnegative(group, "autoLayout.padding.left", padding.left) },
    align: among(group, "autoLayout.align", layout.align, ["start", "center", "end"]), justify: among(group, "autoLayout.justify", layout.justify, ["start", "center", "end", "space-between"]) };
  if (layout.initialization !== undefined) checked.initialization = among(group, "autoLayout.initialization", layout.initialization, ["preserve"]);
  if (layout.order !== undefined) {
    if (!Array.isArray(layout.order)) fail(group, "autoLayout.order must be an array of child ids");
    const flow = flowChildren(group), children = new Set(flow.map((child) => child.id)), seen = new Set();
    if (children.size !== flow.length) fail(group, "children must have unique ids when autoLayout.order is set");
    for (const entry of layout.order) {
      if (typeof entry !== "string" || entry === "") fail(group, "autoLayout.order must contain child ids");
      if (seen.has(entry)) fail(group, `autoLayout.order contains duplicate child "${entry}"`);
      if (!children.has(entry)) fail(group, `autoLayout.order contains unknown child "${entry}"`);
      seen.add(entry);
    }
    if (layout.order.length !== flow.length) fail(group, "autoLayout.order must include every laid-out child exactly once");
    checked.order = [...layout.order];
  }
  if (layout.wrap !== undefined && typeof layout.wrap !== "boolean") fail(group, "autoLayout.wrap must be a boolean");
  if (layout.wrap !== undefined) checked.wrap = layout.wrap;
  if (layout.columns != null && (!Number.isInteger(layout.columns) || layout.columns < 1)) fail(group, "autoLayout.columns must be a positive integer");
  if (layout.columns != null && checked.direction !== "row") fail(group, "autoLayout.columns requires direction \"row\"");
  if (layout.columns != null) checked.columns = layout.columns;
  if (layout.rowGap != null) checked.rowGap = nonnegative(group, "autoLayout.rowGap", layout.rowGap);
  return checked;
}
function orderedChildren(group, layout) {
  const flow = flowChildren(group);
  if (layout.order === undefined) return flow;
  const byId = new Map(flow.map((child) => [child.id, child]));
  return layout.order.map((id) => byId.get(id));
}
function sizingOf(clip) {
  const sizing = clip.layoutSizing;
  if (sizing != null) {
    if (typeof sizing !== "object") fail(clip, "layoutSizing must be an object or null");
    return { width: among(clip, "layoutSizing.width", sizing.width, SIZING), height: among(clip, "layoutSizing.height", sizing.height, SIZING) };
  }
  return { width: "fixed", height: clip.kind === "text" || laysOut(clip) ? "hug" : "fixed" };
}
const effectiveSize = (clip, axis) => clip.size[axis] * (axis === "width" ? clip.transform.scaleX : clip.transform.scaleY);

/** A clip as the layout node Yoga works on; `scales` keeps the scale a text is measured at. */
function projectClip(clip, parent, scales) {
  const sizing = sizingOf(clip);
  if (!parent && (sizing.width === "fill" || sizing.height === "fill")) fail(clip, "root fill requires a native-layout parent");
  const raw = {};
  if (parent) {
    for (const axis of ["width", "height"]) if (sizing[axis] === "fill" && parent.sizing[axis] === "hug") fail(clip, `${axis} fill cannot resolve against a hug parent`);
    const t = clip.transform;
    if (t.rotation !== 0 || t.skewX !== 0 || t.skewY !== 0) fail(clip, "child rotations and skews are unsupported");
    if (!(t.scaleX > 0) || !(t.scaleY > 0)) fail(clip, "child scales must be positive");
    if (laysOut(clip) && (t.scaleX !== 1 || t.scaleY !== 1)) fail(clip, "scaled nested auto-layout groups are unsupported");
    for (const axis of ["width", "height"]) {
      if (sizing[axis] !== "fill") continue;
      const main = (parent.layout.direction === "row") === (axis === "width");
      if (main) Object.assign(raw, { grow: 1, shrink: 1, basis: 0 });
      else raw.alignSelf = "stretch";
    }
  }
  for (const axis of ["width", "height"]) {
    if (sizing[axis] === "fixed") raw[axis] = parent ? effectiveSize(clip, axis) : clip.size[axis];
    if (sizing[axis] === "hug" && clip.kind !== "text" && !laysOut(clip)) raw[axis] = effectiveSize(clip, axis);
  }
  if (laysOut(clip)) {
    const layout = checkedLayout(clip);
    const projected = { ...raw, kind: layout.direction, gap: layout.gap, padding: layout.padding, align: layout.align, justify: layout.justify,
      children: orderedChildren(clip, layout).map((child) => projectClip(child, { layout, sizing }, scales)) };
    if (layout.wrap !== undefined) projected.wrap = layout.wrap;
    if (layout.columns != null) projected.columns = layout.columns;
    if (layout.rowGap != null) projected.rowGap = layout.rowGap;
    return projected;
  }
  if (clip.kind === "text") {
    const node = { ...raw, kind: "text", ...Object.fromEntries(TEXT_FIELDS.map((key) => [key, clip[key]])) };
    if (clip.typography !== undefined) node.typography = clip.typography;
    if (parent && (clip.transform.scaleX !== 1 || clip.transform.scaleY !== 1)) scales.set(node, { x: clip.transform.scaleX, y: clip.transform.scaleY });
    return node;
  }
  if (clip.kind === "media") return { ...raw, kind: "media", assetId: clip.assetId };
  if (clip.kind === "path") return { ...raw, kind: "path", d: clip.d };
  if (clip.kind === "rect" || clip.kind === "group") return { ...raw, kind: "rect" };
  return fail(clip, `kind "${clip.kind}" cannot be a native layout child`);
}
function projectRoot(group) {
  const scales = new Map();
  return { raw: projectClip(group, null, scales), scales };
}

/** The outermost groups that lay out, each with its path in the document. A group inside a component is left
 *  to its component unless it is a frame. */
function collectRoots(document) {
  const roots = [];
  const visit = (clip, path, covered, sealed = false) => {
    if (clip.kind !== "group") return;
    if (clip.autoLayout != null && (!sealed || clip.frame != null)) {
      if (!covered) roots.push({ group: clip, path });
      clip.children.forEach((child, index) => visit(child, [...path, "children", index], laysOut(child)));
      return;
    }
    clip.children.forEach((child, index) => visit(child, [...path, "children", index], false, sealed || clip.component != null));
  };
  document.scenes.forEach((scene, s) => scene.tracks.forEach((track, t) => track.clips.forEach((clip, c) => visit(clip, ["scenes", s, "tracks", t, "clips", c], false))));
  return roots;
}
export const hasAutoLayout = (document) => collectRoots(document).length > 0;

/** A clip in the box the layout gave it. A picture, a path and a plain group keep their own size and are scaled
 *  into the box; anything else takes the box as its size. */
function resizeClip(clip, box) {
  if (clip.kind === "media" && clip.layoutFit && clip.layoutFit !== "fill") {
    if (clip.size.width <= 0 || clip.size.height <= 0) fail(clip, "fitted media needs positive intrinsic dimensions");
    const scale = (clip.layoutFit === "cover" ? Math.max : Math.min)(box.width / clip.size.width, box.height / clip.size.height);
    const width = clip.size.width * scale, height = clip.size.height * scale;
    return { ...resizeClip({ ...clip, layoutFit: null }, { ...box, x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }), layoutFit: clip.layoutFit };
  }
  const intrinsic = clip.kind === "media" || clip.kind === "path" || (clip.kind === "group" && clip.autoLayout == null);
  let size = clip.size, { scaleX, scaleY } = clip.transform;
  if (intrinsic) {
    if ((box.width > 0 && !(size.width > 0)) || (box.height > 0 && !(size.height > 0))) fail(clip, "cannot scale a zero-sized intrinsic box");
    scaleX = size.width === 0 ? scaleX : box.width / size.width;
    scaleY = size.height === 0 ? scaleY : box.height / size.height;
  } else size = { width: box.width / scaleX, height: box.height / scaleY };
  const t = clip.transform;
  const transform = { ...t, x: box.x + (t.flipX ? 1 - t.anchorX : t.anchorX) * box.width, y: box.y + (t.flipY ? 1 - t.anchorY : t.anchorY) * box.height, scaleX, scaleY };
  return laysOut(clip) ? { ...clip, size, transform, children: resizeChildren(clip, box) } : { ...clip, size, transform };
}
/** A child out of the flow keeps its place, but an axis that fills is stretched over the whole group (a card's ground). */
function placeAbsolute(child, parent) {
  const sizing = child.layoutSizing;
  if (sizing == null || (sizing.width !== "fill" && sizing.height !== "fill")) return child;
  const t = child.transform, w = effectiveSize(child, "width"), h = effectiveSize(child, "height");
  const x = sizing.width === "fill" ? { start: 0, extent: parent.width } : { start: t.x - t.anchorX * w, extent: w };
  const y = sizing.height === "fill" ? { start: 0, extent: parent.height } : { start: t.y - t.anchorY * h, extent: h };
  return resizeClip(child, { raw: {}, kind: child.kind, x: x.start, y: y.start, width: x.extent, height: y.extent, children: [] });
}
function resizeChildren(group, box) {
  const boxes = new Map(orderedChildren(group, checkedLayout(group)).map((child, index) => [child, box.children[index]]));
  return group.children.map((child) => (child.layoutAbsolute === true ? placeAbsolute(child, box) : resizeClip(child, boxes.get(child))));
}
function reflowRoot(group, projected, yoga, env) {
  const box = computeLayoutTree(projected.raw, yoga, env, { allowEmpty: true, where: `auto layout group "${group.id}"`, textScale: (raw) => projected.scales.get(raw) });
  return { ...group, size: { width: box.width, height: box.height }, children: resizeChildren(group, box) };
}

/** The layout nodes of the roots that stand on the top clips `fresh` holds: what fonts must be read before `reflow`. */
const rootsOn = (document, fresh) => collectRoots(document).filter((root) => fresh.has(document.scenes[root.path[1]].tracks[root.path[3]].clips[root.path[5]]));
export const reflowNodes = (document, fresh) => rootsOn(document, fresh).map((root) => projectRoot(root.group).raw);

/** Every root on the top clips a change added (`fresh`) laid out, in the document itself. Clips that were there
 *  before keep the layout they were given: nothing a later call adds can move them. */
export function reflow(document, fresh, yoga, env) {
  for (const root of rootsOn(document, fresh)) {
    const laid = reflowRoot(root.group, projectRoot(root.group), yoga, env);
    if (JSON.stringify(laid) === JSON.stringify(root.group)) continue;
    let holder = document;
    for (const key of root.path.slice(0, -1)) holder = holder[key];
    holder[root.path.at(-1)] = JSON.parse(JSON.stringify(laid));
  }
}

/** One frame laid out from plain numbers: what a frame whose layout moves is drawn from at a moment. */
export const solveGroup = (group, yoga, env) => reflowRoot(group, projectRoot(group), yoga, env);
