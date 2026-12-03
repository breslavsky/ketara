// One path on its way to another whose commands are not the same: a star into a circle, a tick into a cross.
// Paths written alike are blended number by number (draw.mjs); these are blended as outlines: the contours of
// both are paired the largest with the largest (one without a partner grows from a point, or shrinks into one),
// walked in the same number of even steps, wound the same way and turned so that their points stand nearest to
// each other, then blended point by point. Ported from ultrafast's `morph` (crates/ultrafast-geom, see
// ../SOURCE.json), with open contours kept open: a line drawn by a stroke stays a line.
const STEP = 0.5, MIN_POINTS = 48, MAX_POINTS = 600;

/** A path's contours as points, curves cut into steps of about half a pixel. */
/** How long a path is, along all of its contours. */
export const pathLength = (commands) => contours(commands).reduce((sum, c) => {
  const pts = c.points;
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return sum + length;
}, 0);

function contours(commands) {
  const out = [];
  let points = [], current = [0, 0], start = [0, 0];
  const end = (closed) => {
    if (points.length > 1) out.push({ points, closed });
    points = [];
  };
  for (const { op, args: a } of commands) {
    if (op === "M") {
      end(false);
      current = start = [a[0], a[1]];
      points.push(current);
      continue;
    }
    const to = op === "Z" ? start : [a.at(-2), a.at(-1)], controls = op === "C" ? [[a[0], a[1]], [a[2], a[3]]] : op === "Q" ? [[a[0], a[1]]] : [];
    const polygon = [current, ...controls, to];
    let length = 0;
    for (let i = 1; i < polygon.length; i++) length += Math.hypot(polygon[i][0] - polygon[i - 1][0], polygon[i][1] - polygon[i - 1][1]);
    const n = controls.length ? Math.max(1, Math.min(400, Math.ceil(length / STEP))) : 1;
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      if (op === "C") points.push([u ** 3 * current[0] + 3 * u * u * t * a[0] + 3 * u * t * t * a[2] + t ** 3 * to[0], u ** 3 * current[1] + 3 * u * u * t * a[1] + 3 * u * t * t * a[3] + t ** 3 * to[1]]);
      else if (op === "Q") points.push([u * u * current[0] + 2 * u * t * a[0] + t * t * to[0], u * u * current[1] + 2 * u * t * a[1] + t * t * to[1]]);
      else if (to[0] !== current[0] || to[1] !== current[1]) points.push(to);
    }
    current = to;
    if (op === "Z") end(true);
  }
  end(false);
  return out;
}

const distance = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
function signedArea(c) {
  let sum = 0;
  for (let i = 0; i < c.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}
function extent(c) {       // how large a contour is: its area, or for a line its box, so that lines pair by size too
  const xs = c.points.map((p) => p[0]), ys = c.points.map((p) => p[1]);
  return Math.max(Math.abs(signedArea(c.points)), (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) * 0.25, 1e-9);
}
const perimeter = (c, closed) => c.reduce((sum, p, i) => (i + 1 < c.length || closed ? sum + distance(p, c[(i + 1) % c.length]) : sum), 0);
/** `n` points evenly spaced along a contour: around it when closed, from its first point to its last when open. */
function resample(c, n, closed) {
  const segments = closed ? c.length : c.length - 1, lengths = Array.from({ length: segments }, (_, i) => distance(c[i], c[(i + 1) % c.length]));
  const total = Math.max(lengths.reduce((a, b) => a + b, 0), 1e-9), out = [];
  let seg = 0, walked = 0;
  for (let k = 0; k < n; k++) {
    const target = (total * k) / (closed ? n : n - 1);
    while (seg < segments - 1 && walked + lengths[seg] < target) walked += lengths[seg++];
    const u = lengths[seg] > 0 ? Math.min(1, Math.max(0, (target - walked) / lengths[seg])) : 0, a = c[seg], b = c[(seg + 1) % c.length];
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
  }
  return out;
}
const centroid = (c) => [c.reduce((s, p) => s + p[0], 0) / c.length, c.reduce((s, p) => s + p[1], 0) / c.length];

/** `from` and `to`: parsed paths (outline.mjs `parsePath`); `t` from 0 to 1. Gives commands of lines to draw. */
export function morphAny(from, to, t) {
  const bySize = (commands) => contours(commands).sort((x, y) => extent(y) - extent(x));
  const a = bySize(from), b = bySize(to), out = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const one = a[i] ?? { points: Array(3).fill(centroid(b[i].points)), closed: b[i].closed }, other = b[i] ?? { points: Array(3).fill(centroid(a[i].points)), closed: a[i].closed };
    const closed = one.closed || other.closed;       // a line that meets a loop is walked as a loop
    const n = Math.min(MAX_POINTS, Math.max(MIN_POINTS, Math.floor(Math.max(perimeter(one.points, closed), perimeter(other.points, closed)) / 3)));
    const ra = resample(one.points, n, closed);
    let rb = resample(other.points, n, closed), best = 0;
    const step = Math.max(1, Math.floor(n / 120));
    const cost = (points, offset) => { let sum = 0; for (let k = 0; k < n; k += step) sum += (ra[k][0] - points[(k + offset) % n][0]) ** 2 + (ra[k][1] - points[(k + offset) % n][1]) ** 2; return sum; };
    if (closed) {
      if (signedArea(ra) * signedArea(rb) < 0) rb.reverse();
      for (let offset = step; offset < n; offset += step) if (cost(rb, offset) < cost(rb, best)) best = offset;       // the turn of the second that lines it up with the first
    } else if (cost([...rb].reverse(), 0) < cost(rb, 0)) rb.reverse();      // an open line is walked from the end nearer the other's start
    for (let k = 0; k < n; k++) {
      const p = ra[k], q = rb[(k + best) % n];
      out.push({ op: k === 0 ? "M" : "L", args: [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t] });
    }
    if (closed) out.push({ op: "Z", args: [] });
  }
  return out;
}
