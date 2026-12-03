// Path data and outlines: `d` parsed into absolute commands, an outline cut into short straight steps (so it can
// be bent along a wave, trimmed to a length or measured), and the box the steps take.
const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, Z: 0 };

export class PathDataError extends Error {}

/** `d` as absolute M, L, C, Q and Z commands; H and V become L. */
export function parsePath(d) {
  const out = [], tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  let i = 0, x = 0, y = 0, startX = 0, startY = 0, op = "";
  while (i < tokens.length) {
    const token = tokens[i];
    if (/[a-zA-Z]/.test(token)) {
      op = token;
      i++;
      if (op.toUpperCase() === "A") throw new PathDataError("arcs (A) cannot morph — export the shape as beziers");
      if (!Object.hasOwn(ARGS, op.toUpperCase())) throw new PathDataError(`unsupported path command "${op}" — M/L/H/V/C/Q/Z only`);
    } else if (op === "") throw new PathDataError("path data must start with a command letter");
    const upper = op.toUpperCase(), relative = op !== upper, need = ARGS[upper];
    if (upper === "Z") {
      out.push({ op: "Z", args: [] });
      x = startX;
      y = startY;
      continue;
    }
    const args = [];
    for (let k = 0; k < need; k++) {
      const n = tokens[i + k] === undefined ? NaN : Number(tokens[i + k]);
      if (!Number.isFinite(n)) throw new PathDataError(`command "${op}" needs ${need} numbers`);
      args.push(n);
    }
    i += need;
    if (upper === "H") {
      x = relative ? x + args[0] : args[0];
      out.push({ op: "L", args: [x, y] });
    } else if (upper === "V") {
      y = relative ? y + args[0] : args[0];
      out.push({ op: "L", args: [x, y] });
    } else {
      const abs = [];
      for (let k = 0; k < args.length; k += 2) abs.push(relative ? x + args[k] : args[k], relative ? y + args[k + 1] : args[k + 1]);
      x = abs[abs.length - 2];
      y = abs[abs.length - 1];
      out.push({ op: upper, args: abs });
      if (upper === "M") {
        startX = x;
        startY = y;
        op = relative ? "l" : "L";     // numbers after a move are lines
      }
    }
  }
  if (out.length === 0) throw new PathDataError("empty path data");
  return out;
}

export function validateBend(bend) {
  if (!Object.values(bend).every(Number.isFinite) || bend.wavelength <= 0 || bend.stretch <= 0) throw new Error("typography: bend needs finite channels, positive wavelength and positive stretch");
}
/** A point moved onto a sine wave along the baseline, pushed out along the wave's normal; pixels in and out. */
export function bendPoint([x, y], bend) {
  const k = (2 * Math.PI) / bend.wavelength, angle = k * x + bend.phase;
  const slope = (bend.amplitude * k * Math.cos(angle)) / bend.stretch, normal = Math.hypot(1, slope);
  return [x * bend.stretch - (y * slope) / normal, bend.amplitude * Math.sin(angle) + y / normal];
}

/** Glyph commands (font units, y up) as contours of points in pixels at `x, y`: cut into steps before any bend,
 *  straight edges and closing edges too, the order and winding of the contours kept. */
export function outlineContours(commands, scale, x, y, bend) {
  const contours = [];
  let points = [], current = [0, 0], start = [0, 0], total = 0;
  const step = bend ? Math.min(0.5 / Math.max(1, bend.stretch), bend.wavelength / 128) : 0.5;
  const add = ([a, b]) => {
    if (++total > 25e4) throw new Error("typography: outline subdivision exceeds 250000 points");
    const p = [x + a * scale, y - b * scale];
    points.push(bend ? bendPoint(p, bend) : p);
  };
  for (const command of commands) {
    const a = command.args;
    if (command.op === "M") {
      if (points.length) contours.push({ points, closed: false });
      points = [];
      current = start = [a[0], a[1]];
      add(current);
      continue;
    }
    const end = command.op === "Z" ? start : [a.at(-2), a.at(-1)];
    const controls = command.op === "C" ? [[a[0], a[1]], [a[2], a[3]]] : command.op === "Q" ? [[a[0], a[1]]] : [];
    const polygon = [current, ...controls, end];
    let length = 0;
    for (let i = 1; i < polygon.length; i++) length += Math.hypot(polygon[i][0] - polygon[i - 1][0], polygon[i][1] - polygon[i - 1][1]) * scale;
    const n = Math.max(1, Math.ceil((length * (controls.length + 1)) / step));
    if (!Number.isFinite(n) || n + total > 25e4) throw new Error("typography: outline subdivision exceeds 250000 points");
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      if (command.op === "C") add([u ** 3 * current[0] + 3 * u * u * t * a[0] + 3 * u * t * t * a[2] + t ** 3 * end[0], u ** 3 * current[1] + 3 * u * u * t * a[1] + 3 * u * t * t * a[3] + t ** 3 * end[1]]);
      else if (command.op === "Q") add([u * u * current[0] + 2 * u * t * a[0] + t * t * end[0], u * u * current[1] + 2 * u * t * a[1] + t * t * end[1]]);
      else add([current[0] + (end[0] - current[0]) * t, current[1] + (end[1] - current[1]) * t]);
    }
    current = end;
    if (command.op === "Z") {
      contours.push({ points, closed: true });
      points = [];
    }
  }
  if (points.length) contours.push({ points, closed: false });
  return contours;
}

export function contourLength(contours) {
  let length = 0;
  for (const { points } of contours) for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return length;
}
/** The first `length` pixels of the contours; a contour cut short stays open. */
export function trimContours(contours, length) {
  const out = [];
  for (const contour of contours) {
    if (length <= 0) break;
    const points = contour.points.length ? [contour.points[0]] : [];
    let complete = true;
    for (let i = 1; i < contour.points.length; i++) {
      const a = contour.points[i - 1], b = contour.points[i], segment = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (segment > length) {
        points.push([a[0] + ((b[0] - a[0]) * length) / segment, a[1] + ((b[1] - a[1]) * length) / segment]);
        length = 0;
        complete = false;
        break;
      }
      points.push(b);
      length -= segment;
    }
    if (points.length > 1) out.push({ points, closed: complete && contour.closed });
  }
  return out;
}
export function contourBounds(contours) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { points } of contours) for (const [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("typography: non-finite outline geometry");
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return Number.isFinite(left) ? { x: left, y: top, width: right - left, height: bottom - top } : null;
}
