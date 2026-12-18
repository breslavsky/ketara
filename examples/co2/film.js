// A data story for a feed, 4:5: the carbon dioxide in the air at Mauna Loa, every year since 1959, drawn from NOAA's
// own file (noaa-co2-annmean-mlo.txt, gml.noaa.gov/ccgg/trends). Nothing is typed in by hand: the line, the years,
// the bars and the numbers are read from the file. The scenes stand on the places music-sync laid (--places 3).
import fs from "node:fs";
import { kit, beats } from "./lib/kit.js";
import { fx } from "./lib/fx.js";

const rows = fs.readFileSync("noaa-co2-annmean-mlo.txt", "utf8").split("\n")
  .filter((l) => l.trim() && !l.startsWith("#")).map((l) => l.trim().split(/\s+/).map(Number))
  .map(([year, ppm]) => ({ year, ppm }));
const first = rows[0], last = rows[rows.length - 1];

export default async (ctx) => {
  const { rect } = ctx;
  const W = 1080, H = 1350, PAD = 84;
  const C = { ground: "#0a1220", ink: "#eef2f7", hot: "#ff6a4d", muted: "#7d8aa0", grid: "#1c2a40" };
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: C.ground });
  const display = await p.add("assets/fonts/fraunces/fraunces-all-normal.woff2");
  const mono = await p.add("assets/fonts/geist-mono/geist-mono-all-normal.woff2");
  const k = kit(ctx, { font: display, weight: 600, ink: C.ink, accent: C.hot, muted: C.muted, frame: { w: W, h: H } });
  const m = kit(ctx, { font: mono, weight: 500, ink: C.ink, accent: C.hot, muted: C.muted, frame: { w: W, h: H } });
  const x = fx(ctx, { w: W, h: H, accent: C.hot, night: C.ground });
  const b = beats(124, 0);
  const P = [0, 9.17, 15.47, 19];   // derived/track/melodic-techno-story-from-build-19s.cut.json
  const len = (i) => P[i + 1] - P[i], on = (i, n) => b(n) - P[i];

  // the chart's box and the file's points in it
  const box = { x: PAD, y: 520, w: W - 2 * PAD, h: 600 }, LO = 310, HI = 430;
  const px = (r) => ((r.year - first.year) / (last.year - first.year)) * box.w;
  const py = (r) => box.h - ((r.ppm - LO) / (HI - LO)) * box.h;
  const line = rows.map((r, i) => `${i ? "L" : "M"}${px(r).toFixed(1)} ${py(r).toFixed(1)}`).join(" ");
  const grid = [320, 360, 400].map((v) => [
    rect({ x: box.x, y: box.y + box.h - ((v - LO) / (HI - LO)) * box.h, width: box.w, height: 2, fill: C.grid }),
    m.T(String(v), { x: box.x, y: box.y + box.h - ((v - LO) / (HI - LO)) * box.h - 44, size: 30, color: C.muted }),
  ]).flat();

  // 0. the line draws itself, the year and the reading running beside it. The engine draws a line by its length
  // on k.draw's curve, so the moment the line's head reaches each year is worked out here, and both numbers are
  // keyed to the file's own values at those moments: the reading is the year's, never a straight run between ends.
  const DRAW_AT = on(0, 4), DRAW = on(0, 18) - DRAW_AT;
  const pts = rows.map((r) => [px(r), py(r)]), run = [0];
  for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const ease = (s, a, b) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;   // k.draw's [0.45, 0, 0.25, 1]
  const timeOf = (share) => {   // when the drawn share of the line reaches `share`
    let lo = 0, hi = 1;
    for (let n = 0; n < 40; n++) { const mid = (lo + hi) / 2; (ease(mid, 0, 1) < share ? (lo = mid) : (hi = mid)); }
    return ease(lo, 0.45, 0.25) * DRAW;
  };
  const keyed = (node, value) => Object.assign(node, { animate: [{ property: "number",
    keyframes: rows.map((r, i) => ({ at: +timeOf(run[i] / run[run.length - 1]).toFixed(3), value: value(r), easing: "linear" })) }] });
  p.compose(k.scene([
    k.backdrop({ look: "night", dur: len(0), color: C.ground, light: "#2a4a7a", lightAt: { x: 0.75, y: 0.15 } }),
    k.T("The air at Mauna Loa,", { x: PAD, y: 110, size: 64 }),
    k.rise("measured every year.", { x: PAD, y: 196, size: 64, color: C.muted, at: on(0, 2) }),
    keyed(m.count(last.year, { x: PAD, y: 330, size: 96, from: first.year, thousands: "", at: DRAW_AT, dur: DRAW }), (r) => r.year),
    keyed(m.count(last.ppm, { x: W - PAD - 420, y: 330, w: 420, size: 96, from: first.ppm, decimals: 0, suffix: " ppm", align: "right", color: C.hot, at: DRAW_AT, dur: DRAW }), (r) => r.ppm),
    ...grid,
    k.draw(line, { ...box, color: C.hot, width: 8, at: DRAW_AT, dur: DRAW }),
  ], { w: W, h: H, bg: C.ground, dur: len(0) }), { at: P[0], dur: len(0), name: "line" });

  // 1. every year a bar, each higher than the last, rising in waves on the beats
  const bw = box.w / rows.length;
  const bars = rows.map((r, i) => {
    const h = ((r.ppm - LO) / (HI - LO)) * box.h;
    return k.wipe([rect({ x: 0, y: 0, width: Math.max(2, bw - 4), height: h, fill: i === rows.length - 1 ? C.hot : "#3b5478", radius: 3 })],
      { x: box.x + i * bw, y: box.y + box.h - h, w: Math.max(2, bw - 4), h, from: "bottom", at: on(1, 20) + (i / rows.length) * (b(4) - 0.1), dur: 0.35 });
  });
  p.compose(k.scene([
    k.backdrop({ look: "night", dur: len(1), color: C.ground, light: "#2a4a7a", lightAt: { x: 0.25, y: 0.2 } }),
    k.T("Every year", { x: PAD, y: 110, size: 76 }),
    k.rise("higher than the last.", { x: PAD, y: 206, size: 76, color: C.hot, at: on(1, 22) }),
    ...bars,
    m.T(String(first.year), { x: box.x, y: box.y + box.h + 24, size: 32, color: C.muted }),
    m.T(String(last.year), { x: box.x + box.w - 90, y: box.y + box.h + 24, size: 32, color: C.hot }),
  ], { w: W, h: H, bg: C.ground, dur: len(1) }), { at: P[1], dur: len(1), name: "bars" });

  // 2. the drop: how much more, in one lifetime
  const more = Math.round(last.ppm - first.ppm);
  p.compose(k.scene([
    k.backdrop({ look: "night", dur: len(2), color: C.ground, light: C.hot, lightAt: { x: 0.5, y: 0.4 } }),
    k.count(more, { x: 0, y: 380, w: W, size: 330, align: "center", prefix: "+", color: C.hot, at: 0, dur: b(2) }),
    k.rise("parts per million\nin one lifetime.", { x: 0, y: 800, w: W, size: 72, align: "center", at: b(2) }),
    m.T("Data: NOAA GML and Scripps, Mauna Loa", { x: 0, y: H - 120, w: W, size: 28, align: "center", color: C.muted }),
  ], { w: W, h: H, bg: C.ground, dur: len(2) }), { at: P[2], dur: len(2), name: "lifetime" });

  p.compose(k.grade({ grain: { amount: 0.045 } }), { at: 0, dur: P[3], name: "grade" });
  const music = await p.add("assets/audio/melodic-techno-story-from-build-19s.m4a");
  p.cut(music, { at: 0, dur: P[3] });
};
