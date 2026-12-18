// The showreel, after the edit of a reference film shot by shot: a bet against a countdown, small lines that a glowing
// dot writes word by word (it underlines, strikes out, clicks), and between them words as large as the frame, on the
// hits of steve.mp3 (its grid and places measured by music-sync: derived/track/steve.json, steve.cut.json).
// Its footage (generated clips), its track and its phone videos are not in this repository, so a clone reads this
// script but does not build it; the film itself is on the page and, in 4K, in the release v0.1.0.
import fs from "node:fs";
import { kit } from "./lib/kit.js";

export default async (ctx) => {
  const { rect, frame } = ctx;
  const W = 1920, H = 1080, FPS = 30;
  const MAP = JSON.parse(fs.readFileSync("derived/track/steve.json", "utf8"));
  const B = (n) => +(MAP.grid.firstBeat + n * MAP.grid.beat).toFixed(3);   // the n-th beat of the song
  // every moment inside a shot stands on the song's grid: a shot starts on a hit, so its own seconds snap to eighths
  const Q = MAP.grid.beat, snap = (t, q = Q / 2) => +(Math.round(t / q) * q).toFixed(3);
  // the song's places: hits at 5.6, 8.833 (the build), 10.367 (the drop), 12.767, 15.167, 18.367, 21.567
  const HIT = { blown: 5.6, take: B(18), build: 8.808, drop: 10.367, card: 12.767, no: 16.767, not: 17.567, burst: 20.367, name: 21.567 };
  const DUR = 72.76;
  const C = { ground: "#0b0b0d", ink: "#f1eee9", dim: "#86827c", hot: "#ff4a1c", paper: "#f1eee9", black: "#0b0b0d" };
  const p = await ctx.project({ size: `${W}x${H}`, fps: FPS, background: C.ground });
  const sans = await p.add("assets/fonts/geist/geist-all-normal.woff2");
  const mono = await p.add("assets/fonts/geist-mono/geist-mono-all-normal.woff2");
  const serif = await p.add("assets/fonts/fraunces/fraunces-all-italic.woff2");
  const wide = await p.add("assets/fonts/unbounded/unbounded-all-normal.woff2");
  const k = kit(ctx, { font: sans, weight: 500, ink: C.ink, accent: C.hot, muted: C.dim, frame: { w: W, h: H } });
  const m = kit(ctx, { font: mono, weight: 500, ink: C.ink, muted: C.dim, frame: { w: W, h: H } });
  const s = kit(ctx, { font: serif, weight: 400, ink: C.ink, frame: { w: W, h: H } });
  const b = kit(ctx, { font: wide, weight: 800, ink: C.ink, frame: { w: W, h: H } });
  const POP = [0.34, 1.56, 0.64, 1], OUT = [0.16, 1, 0.3, 1], IN = [0.55, 0, 0.9, 0.4], GLIDE = [0.65, 0, 0.35, 1], SNAP = [0.2, 0, 0, 1];
  const BLUR = { samples: 6, shutter: 0.5 };
  const r3 = (v) => +v.toFixed(3);
  /** "f✦cking" in the serif, its vowel a four-pointed sparkle (no font here has the sign): nodes in a box at x, y. */
  const sparkle = (z) => `M${z / 2} 0 Q${z * 0.56} ${z * 0.44} ${z} ${z / 2} Q${z * 0.56} ${z * 0.56} ${z / 2} ${z} Q${z * 0.44} ${z * 0.56} 0 ${z / 2} Q${z * 0.44} ${z * 0.44} ${z / 2} 0 Z`;
  const fword = (size, x, y, color) => {
    const f = s.width("f", size, 400), z = size * 0.5, rest = s.width("cking", size, 400);
    return { w: f + z + rest + size * 0.08, nodes: [s.T("f", { x, y, size, color }), ctx.path({ x: x + f + size * 0.02, y: y + size * 0.42, width: z, height: z, d: sparkle(z), fill: color }),
      s.T("cking", { x: x + f + z + size * 0.06, y, size, color })] };
  };

  // ---- the dot: a white-hot core in a lime glow
  const soft = (r, alpha, blur) => rect({ x: -r, y: -r, width: 2 * r, height: 2 * r, radius: r, fill: C.hot, opacity: alpha,
    animate: [{ property: "blur", keyframes: [{ at: 0, value: blur }, { at: 0.01, value: blur }] }] });
  const glow = (r = 7) => [soft(r * 13, 0.2, r * 10), soft(r * 5, 0.42, r * 3.5), soft(r * 2, 0.9, r * 0.9),
    rect({ x: -r, y: -r, width: 2 * r, height: 2 * r, radius: r, fill: "#fff0e4" })];
  /** The dot on its way: moves [{ at, x, y, move, curve }] in the shot's own seconds, the first one where it starts. A
   *  move takes `move` seconds and ends on `at`; between moves it holds. o.pulse: times it flares. */
  const dot = (moves, o = {}) => {
    const kx = [], ky = [];
    moves.forEach((mv, i) => {
      if (!i) { kx.push({ at: 0, value: mv.x }); ky.push({ at: 0, value: mv.y }); return; }
      const last = kx.at(-1).at, start = r3(Math.max(last + 0.002, mv.at - (mv.move ?? 0.12))), prev = moves[i - 1];
      if (start > last + 0.001) { kx.push({ at: start, value: prev.x }); ky.push({ at: start, value: prev.y }); }
      kx.at(-1).easing = mv.curve ?? OUT; ky.at(-1).easing = mv.curve ?? OUT;
      const end = r3(Math.max(mv.at, kx.at(-1).at + 0.002));
      kx.push({ at: end, value: mv.x }); ky.push({ at: end, value: mv.y });
    });
    const pulse = [{ at: 0, value: o.from ?? 1 }];
    for (const t of (o.pulse || []).map((v) => Math.max(0.03, snap(v)))) if (t - 0.02 > pulse.at(-1).at + 0.005) pulse.push({ at: r3(Math.max(pulse.at(-1).at + 0.01, t - 0.02)), value: 1, easing: OUT }, { at: r3(t + 0.06), value: 1.9, easing: OUT }, { at: r3(t + 0.4), value: 1 });
    if (pulse.length === 1) pulse.push({ at: 0.01, value: o.from ?? 1 });
    return frame({ x: 0, y: 0, width: 1, height: 1, layout: "none", motionBlur: { samples: 10, shutter: 0.9 }, ...(o.until ? { duration: o.until } : {}), animate: [{ property: "offsetX", keyframes: kx }, { property: "offsetY", keyframes: ky }] },
      [frame({ x: 0, y: 0, width: 1, height: 1, layout: "none", animate: [{ property: "scale", keyframes: pulse }] }, glow(o.r ?? 7))]);
  };
  /** A line written word by word: each word comes up as it is written. Returns its nodes and where the dot stands after
   *  each word ({ t, x, y, start, w }). */
  const write = (kt, content, o) => {
    const weight = o.weight ?? 500, space = o.size * 0.27, nodes = [], ends = [];
    let x = o.x;
    content.split(" ").forEach((w, i) => {
      const t = Math.max(0.02, snap(o.times?.[i] ?? o.at + i * (o.gap ?? 0.15))), ww = kt.width(w, o.size, weight), color = o.colors?.[i] ?? o.color ?? C.ink;
      nodes.push(frame({ x, y: o.y, width: ww + o.size * 0.4, height: o.size * 1.45, layout: "none", at: r3(t), origin: "center",
        animate: [{ property: "opacity", keyframes: [{ at: 0, value: 0, easing: OUT }, { at: 0.06, value: 1 }] }, { property: "offsetY", keyframes: [{ at: 0, value: o.size * 0.7, easing: POP }, { at: 0.3, value: 0 }] },
          { property: "scale", keyframes: [{ at: 0, value: 0.55, easing: POP }, { at: 0.3, value: 1 }] }, { property: "rotation", keyframes: [{ at: 0, value: i % 2 ? 7 : -7, easing: POP }, { at: 0.3, value: 0 }] }] },
        [kt.T(w, { x: 0, y: 0, size: o.size, weight, color })]));
      ends.push({ t: r3(t), x: x + ww + o.size * 0.32, y: o.y + o.size * (o.mid ?? 0.66), start: x, w: ww });
      x += ww + space;
    });
    return { nodes, ends, end: x - space };
  };
  /** A word that lands as large as it is, a little large first, blurred by its own speed. */
  const slam = (content, o) => {
    const size = o.size, w = b.width(content, size, 800), pad = size * 0.2;
    let lx = pad; const letters = [...content].map((ch, i) => { const cw = b.width(ch, size, 800), x = lx; lx += cw;
      return frame({ x, y: pad, width: cw + size * 0.1, height: size * 1.3, layout: "none", origin: "center", at: r3(i * 0.04 + 0.001), motionBlur: BLUR,
        animate: [{ property: "scale", keyframes: [{ at: 0, value: 1.9, easing: SNAP }, { at: 0.18, value: 1 }] }, { property: "offsetY", keyframes: [{ at: 0, value: -size * 0.35, easing: SNAP }, { at: 0.18, value: 0 }] },
          { property: "opacity", keyframes: [{ at: 0, value: 0, easing: OUT }, { at: 0.05, value: 1 }] }] }, [b.T(ch, { x: 0, y: 0, size, weight: 800, color: o.color ?? C.ink })]); });
    return frame({ x: o.x - pad, y: o.y - pad, width: w + 2 * pad, height: size * 1.3 + 2 * pad, layout: "none", origin: "center", at: r3(o.at ?? 0.001),
      animate: [{ property: "scale", keyframes: [{ at: 0, value: o.from ?? 1.3, easing: SNAP }, { at: 0.3, value: 1 }] }] }, letters);
  };
  const shots = [];
  /** A shot: it whips in from a side blurred, turns a little while it holds, punches on its hits and whips out. */
  // real footage (generated): a clip under a shot, its sound off, darkened so the words stay on top
  const FOOT = Object.fromEntries(await Promise.all(["blown", "city", "native", "rocket", "car", "dawn"].map(async (n) => [n, await p.add(`assets/footage/${n}.mp4`)])));
  const footage = (n, o = {}) => frame({ x: 0, y: 0, width: W, height: H, layout: "none", at: o.at ?? 0, origin: "center",
    animate: [{ property: "scale", keyframes: [{ at: 0, value: o.from ?? 1.12, easing: GLIDE }, { at: o.dur ?? 1.5, value: 1 }] }, { property: "opacity", keyframes: [{ at: 0, value: 0 }, { at: 0.06, value: 1 }] }] }, [
    ctx.media({ file: FOOT[n], x: 0, y: 0, width: W, height: H, fit: "cover", muted: true, trim: { start: o.trim ?? 0, end: 5 } }),
    rect({ x: 0, y: 0, width: W, height: H, fill: "#000000", opacity: o.dim ?? 0.45 }),
    ...(o.tint ? [rect({ x: 0, y: 0, width: W, height: H, fill: C.hot, opacity: o.tint, blendMode: "multiply" })] : [])]);
  const shot = (from, to, bg, kids, push = 1.025, o = {}) => {
    const len = r3(to - from), dir = o.dir ?? (shots.length % 2 ? -1 : 1), d = 340, out = o.exit !== false && len > 0.7;
    const drift = len > 1 ? 70 : 30, sc = [{ at: 0, value: 1.16, easing: SNAP }, { at: 0.24, value: 1 }];
    const ox = [{ at: 0, value: dir * d, easing: SNAP }, { at: 0.24, value: dir * drift, easing: GLIDE }, { at: r3(len - (out ? 0.17 : 0.01)), value: -dir * drift }];
    const bl = [{ at: 0, value: 22, easing: SNAP }, { at: 0.2, value: 0 }];
    for (const t of (o.punches || []).map((v) => snap(v))) if (t - 0.01 > sc.at(-1).at + 0.01 && t + 0.4 < len - (out ? 0.2 : 0.02)) sc.push({ at: r3(t - 0.01), value: 1, easing: SNAP }, { at: r3(t + 0.06), value: 1.07, easing: OUT }, { at: r3(t + 0.4), value: 1 });
    if (out) { sc.push({ at: r3(len - 0.17), value: 1, easing: IN }, { at: r3(len - 0.01), value: 1.1 }); ox.at(-1).easing = IN; ox.push({ at: r3(len - 0.01), value: -dir * d });
      bl.push({ at: r3(len - 0.14), value: 0, easing: IN }, { at: r3(len - 0.01), value: 18 }); }
    const rig = frame({ x: 0, y: 0, width: W, height: H, layout: "none", origin: "center", animate: [{ property: "scale", keyframes: sc }, { property: "offsetX", keyframes: ox }, { property: "blur", keyframes: bl },
      { property: "offsetY", keyframes: [{ at: 0, value: 26, easing: GLIDE }, { at: r3(len - 0.01), value: -26 }] },
      { property: "rotation", keyframes: [{ at: 0, value: -dir * 1.4, easing: GLIDE }, { at: r3(len - 0.01), value: dir * 1.4 }] }] }, kids);
    shots.push({ from: r3(from), to: r3(to), node: k.scene([rig], { w: W, h: H, bg, dur: len, push: push + 0.05 }) });
  };
  const appear = (at, kids, o = {}) => frame({ x: 0, y: 0, width: W, height: H, layout: "none", at: r3(at), ...(o.dur ? { duration: r3(o.dur) } : {}),
    animate: [{ property: "opacity", keyframes: [{ at: 0, value: 0, easing: OUT }, { at: o.fade ?? 0.12, value: 1 }] }] }, kids);
  /** A thing thrown out of the frame: it turns, flies and fades, blurred by its speed. */
  const thrown = (node, o) => {
    const a = r3(o.at), z = r3(o.at + (o.dur ?? 0.45));
    return frame({ x: o.x, y: o.y, width: o.w, height: o.h, layout: "none", origin: "center", motionBlur: BLUR,
      animate: [{ property: "offsetX", keyframes: [{ at: a, value: 0, easing: IN }, { at: z, value: o.dx }] },
        { property: "offsetY", keyframes: [{ at: a, value: 0, easing: IN }, { at: z, value: o.dy }] },
        { property: "rotation", keyframes: [{ at: a, value: 0, easing: IN }, { at: z, value: o.turn }] },
        { property: "opacity", keyframes: [{ at: r3(a + (z - a) * 0.4), value: 1, easing: IN }, { at: z, value: 0 }] }] }, [node]);
  };
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // ---- 1. the bet: the dot lights up and writes it (the quiet start of the song)
  {
    const L1 = write(k, "I bet that in a minute and a half,", { x: 600, y: 360, size: 40, times: [0.85, 1.0, 1.15, 2.05, 2.2, 2.35, 3.25, 3.4, 3.55] });
    const L2 = write(k, "you'll be", { x: 600, y: 428, size: 40, times: [4.15, 4.3] });
    const fx = L2.end + 18, fsize = 66, fw = fword(fsize, 0, 0, C.hot).w, fy = 428 - 24;
    const minute = L1.ends[5], under = { x: L1.ends[4].start, w: minute.x - 14 - L1.ends[4].start };
    // the swoop from the end of the first line, out to the right and back to the start of the second
    const e = L1.ends[8], P = [{ x: e.x, y: e.y }, { x: e.x + 380, y: e.y - 120 }, { x: e.x + 260, y: 560 }, { x: 588, y: 458 }];
    const sw = (u) => { const v = 1 - u, c = [v ** 3, 3 * v * v * u, 3 * v * u * u, u ** 3]; return { x: c.reduce((a, w, i) => a + w * P[i].x, 0), y: c.reduce((a, w, i) => a + w * P[i].y, 0) }; };
    const swoop = Array.from({ length: 8 }, (_, i) => ({ ...sw((i + 1) / 8), at: r3(3.75 + ((i + 1) / 8) * 0.34), move: 0.04, curve: "linear" }));
    const trail = `M${e.x} ${e.y} C${P[1].x} ${P[1].y} ${P[2].x} ${P[2].y} ${P[3].x} ${P[3].y}`;
    shot(0, HIT.blown, C.ground, [
      // the spark: a line of light across it and a ring that opens
      frame({ x: 960, y: 430, width: 1, height: 1, layout: "none", duration: 0.8, animate: [{ property: "scaleX", keyframes: [{ at: 0, value: 0.01, easing: OUT }, { at: 0.35, value: 1, easing: IN }, { at: 0.8, value: 0.01 }] }] },
        [rect({ x: -420, y: -1, width: 840, height: 2, radius: 1, fill: C.hot, opacity: 0.5 })]),
      frame({ x: 960, y: 430, width: 1, height: 1, layout: "none", animate: [{ property: "scale", keyframes: [{ at: 0, value: 0.2, easing: OUT }, { at: 0.9, value: 1 }] }] },
        [rect({ x: -330, y: -330, width: 660, height: 660, radius: 330, fill: "#00000000", strokeWidth: 1.5, strokeColor: "#ffffff18" })]),
      ...L1.nodes, ...L2.nodes,
      k.draw(`M0 4 L${under.w.toFixed(1)} 4`, { x: under.x, y: minute.y + 20, w: under.w, h: 8, color: C.hot, width: 3, at: snap(2.5), dur: 0.3 }),
      frame({ x: 0, y: 0, width: W, height: H, layout: "none", at: 3.72, animate: [{ property: "opacity", keyframes: [{ at: 0, value: 1 }, { at: 0.3, value: 1, easing: OUT }, { at: 0.75, value: 0 }] }] },
        [k.draw(trail, { x: 0, y: 0, w: W, h: H, color: C.hot, width: 3, at: 0, dur: 0.34 })]),
      frame({ x: fx, y: fy, width: fw + 40, height: fsize * 1.5, layout: "none", clip: true, at: 4.55, reveal: { from: "left", duration: 0.4, easing: "house" } },
        fword(fsize, 0, 0, C.hot).nodes),
      dot([{ at: 0, x: 960, y: 430 }, ...L1.ends.slice(0, 4).map((d) => ({ ...d, at: d.t + 0.08 })),
        { at: 2.5, x: under.x, y: minute.y + 24, move: 0.12 }, { at: 2.8, x: under.x + under.w, y: minute.y + 24, move: 0.3, curve: GLIDE }, { at: 2.95, x: minute.x, y: minute.y, move: 0.12 },
        ...L1.ends.slice(6).map((d) => ({ ...d, at: d.t + 0.08 })), ...swoop,
        ...L2.ends.map((d) => ({ ...d, at: d.t + 0.08 })), { at: 4.55, x: fx, y: fy + fsize * 0.62, move: 0.1 }, { at: 4.95, x: fx + fw + 14, y: fy + fsize * 0.62, move: 0.4, curve: [0.4, 0, 0.2, 1] }],
        { from: 0.001, pulse: [0.2, 0.85, 2.05, 3.25, 4.95] }),
    ], 1.05, { punches: [4.55] });
  }
  // ---- 2. BLOWN on the entry of the song, AWAY on the next beat, and the letters fly apart
  {
    const S = 250, X = 300, Y1 = 330, Y2 = 600, LET = (word, y, at) => {
      const out = []; let x = X;
      for (const ch of word) { const w = b.width(ch, S, 800); out.push({ ch, x, y, w }); x += w; }
      return { out, end: x, at };
    };
    const words = [LET("BLOWN", Y1, 0), LET("AWAY", Y2, r3(B(15) - HIT.blown))], SHATTER = 1.0;
    const kids = [
      footage("blown", { dim: 0.35, trim: 0.8 }),
      k.T("you'll be", { x: X + 8, y: Y1 - 70, size: 30, color: C.ink }),
      ...fword(50, X + 8 + k.width("you'll be", 30, 500) + 12, Y1 - 96, C.hot).nodes,
    ];
    for (const wd of words) kids.push(frame({ x: 0, y: 0, width: W, height: H, layout: "none", origin: "center", at: r3(wd.at + 0.001), motionBlur: BLUR,
      animate: [{ property: "scale", keyframes: [{ at: 0, value: 1.22, easing: SNAP }, { at: 0.16, value: 1 }] }, { property: "opacity", keyframes: [{ at: 0, value: 0, easing: OUT }, { at: 0.04, value: 1 }] }] },
      wd.out.map((l, i) => thrown(frame({ x: 0, y: 0, width: l.w + 20, height: S * 1.3, layout: "none", at: r3(i * 0.035 + 0.001), animate: [{ property: "offsetY", keyframes: [{ at: 0, value: -S * 0.5, easing: SNAP }, { at: 0.2, value: 0 }] }, { property: "opacity", keyframes: [{ at: 0, value: 0 }, { at: 0.05, value: 1 }] }] }, [b.T(l.ch, { x: 0, y: 0, size: S, weight: 800 })]), { x: l.x, y: l.y, w: l.w, h: S * 1.3, at: SHATTER - wd.at + rnd() * 0.08, dur: 0.4,
        dx: 500 + rnd() * 900, dy: (rnd() - 0.5) * 700, turn: (rnd() - 0.5) * 140 }))));
    // dust that leaves with the letters
    for (let i = 0; i < 60; i++) {
      const x = X + rnd() * (words[0].end - X), y = Y1 + rnd() * (Y2 + S - Y1), sz = 2 + rnd() * 5;
      kids.push(frame({ x, y, width: sz, height: sz, layout: "none", at: r3(SHATTER + rnd() * 0.05),
        animate: [{ property: "offsetX", keyframes: [{ at: 0, value: 0, easing: OUT }, { at: 0.5, value: 300 + rnd() * 1100 }] }, { property: "offsetY", keyframes: [{ at: 0, value: 0, easing: OUT }, { at: 0.5, value: (rnd() - 0.5) * 500 }] },
          { property: "opacity", keyframes: [{ at: 0, value: 1 }, { at: 0.2, value: 1, easing: OUT }, { at: 0.5, value: 0 }] }] }, [rect({ x: 0, y: 0, width: sz, height: sz, fill: "#d8d8d2" })]));
    }
    const d1 = { x: words[0].end + 40, y: Y1 + S * 0.95 }, d2 = { x: words[1].end + 40, y: Y2 + S * 0.95 };
    kids.push(dot([{ at: 0, ...d1 }, { at: r3(words[1].at + 0.05), ...d2, move: 0.1 }, { at: SHATTER + 0.35, x: 1500, y: 700, move: 0.35, curve: IN }], { pulse: [0.02, r3(words[1].at + 0.05)] }));
    shot(HIT.blown, HIT.take, C.ground, kids, 1.06, { punches: [r3(B(15) - HIT.blown)], exit: false });
  }
  // ---- 3. Take a seat: the words fall onto a line, the dot is its full stop
  {
    const LY = 640, S = 100, x0 = 640, take = s.width("Take", S), aw = s.width("a", S), sw = s.width("seat", S), sp = S * 0.26;
    const fall = (w, x, at) => frame({ x, y: LY - S * 1.08, width: s.width(w, S) + 20, height: S * 1.4, layout: "none", at: r3(at), motionBlur: BLUR,
      animate: [{ property: "offsetY", keyframes: [{ at: 0, value: -620, easing: [0.5, 0, 0.9, 0.6] }, { at: 0.2, value: 0, easing: OUT }, { at: 0.3, value: -10, easing: [0.5, 0, 0.5, 1] }, { at: 0.4, value: 0 }] }] },
      [s.T(w, { x: 0, y: 0, size: S })]);
    const stop = { x: x0 + take + sp + aw + sp + sw + 16, y: LY - 14 };
    shot(HIT.take, HIT.build, C.ground, [
      frame({ x: 80, y: LY, width: 1760, height: 2, layout: "none", animate: [{ property: "scaleX", keyframes: [{ at: 0, value: 0.05, easing: OUT }, { at: 0.5, value: 1 }] }] }, [rect({ x: 0, y: 0, width: 1760, height: 1.5, fill: "#ffffff26" })]),
      s.rise("Take", { x: x0, y: LY - S * 1.08, size: S, at: 0.02 }),
      fall("a", x0 + take + sp, 0.4), fall("seat", x0 + take + sp + aw + sp, 0.8),
      dot([{ at: 0, x: 1700, y: 300 }, { at: 0.3, x: x0 + take + 18, y: LY - 14, move: 0.3, curve: GLIDE }, { at: 1.15, ...stop, move: 0.25, curve: [0.3, 0, 0.3, 1.6] }], { pulse: [1.15] }),
    ], 1.06, { punches: [1.15] });
  }
  // ---- 4. the question, written on the build; MOTION GRAPHICS on the drop, stretched away before the next hit
  {
    const Q = write(s, "What if I told you that", { x: 330, y: 280, size: 62, mid: 0.6, times: [0.04, 0.24, 0.42, 0.6, 0.8, 1.15] });
    const S = 210, X = 330, y1 = 390, y2 = 610, w1 = b.width("MOTION", S, 800), w2 = b.width("GRAPHICS", S, 800);
    const line = (word, y, at, w) => frame({ x: X, y, width: w + 40, height: S * 1.3, layout: "none", clip: true, at: r3(at), reveal: { from: "left", duration: 0.28, easing: "house" } }, [b.T(word, { x: 0, y: 0, size: S, weight: 800 })]);
    const drop = r3(HIT.drop - HIT.build), len = r3(HIT.card - HIT.build), go = r3(len - 0.4);
    shot(HIT.build, HIT.card, C.ground, [
      footage("city", { at: drop, dim: 0.5, from: 1.3, dur: 0.6 }),
      frame({ x: 0, y: 0, width: W, height: H, layout: "none", origin: "center", motionBlur: BLUR,
        animate: [{ property: "scaleX", keyframes: [{ at: 0, value: 1 }, { at: go, value: 1, easing: IN }, { at: r3(len - 0.05), value: 1.5 }] },
          { property: "opacity", keyframes: [{ at: 0, value: 1 }, { at: go, value: 1, easing: IN }, { at: r3(len - 0.05), value: 0 }] }] }, [
        ...Q.nodes, line("MOTION", y1, drop, w1), line("GRAPHICS", y2, drop + 0.18, w2)]),
      dot([{ at: 0, x: 200, y: 330 }, ...Q.ends.map((d) => ({ ...d, at: d.t + 0.08 })),
        { at: drop, x: X, y: y1 + S * 0.62, move: 0.08 }, { at: r3(drop + 0.28), x: X + w1 + 30, y: y1 + S * 0.62, move: 0.28, curve: [0.3, 0, 0.2, 1] },
        { at: r3(drop + 0.34), x: X, y: y2 + S * 0.62, move: 0.06 }, { at: r3(drop + 0.62), x: X + w2 + 30, y: y2 + S * 0.62, move: 0.28, curve: [0.3, 0, 0.2, 1] },
        { at: r3(len - 0.05), x: 1900, y: y2 + S * 0.62, move: 0.3, curve: IN }], { pulse: [1.23, drop] }),
    ], 1.04, { exit: false, punches: [drop] });
  }
  // ---- 5. it was a film: the words in a card, a dock below it; the dot opens the browser and the browser is thrown out
  {
    const CW = 580, CH = 340, CX = 960 - CW / 2, CY = 340;
    const corner = (x, y, sx, sy) => [rect({ x: x - (sx < 0 ? 20 : 0), y, width: 20, height: 2, fill: C.hot }), rect({ x, y: y - (sy < 0 ? 20 : 0), width: 2, height: 20, fill: C.hot })];
    const card = frame({ x: CX, y: CY, width: CW, height: CH, layout: "none", origin: "center", motionBlur: BLUR,
      animate: [{ property: "scale", keyframes: [{ at: 0, value: 2.6, easing: SNAP }, { at: 0.3, value: 1 }] }] }, [
      rect({ x: 0, y: 0, width: CW, height: CH, radius: 6, fill: "#0f1011", strokeWidth: 1, strokeColor: "#ffffff1c" }),
      ...corner(-12, -12, 1, 1), ...corner(CW + 10, -12, -1, 1), ...corner(-12, CH + 10, 1, -1), ...corner(CW + 10, CH + 10, -1, -1),
      rect({ x: 26, y: 22, width: 7, height: 7, radius: 4, fill: C.hot }), m.T("THIS FILM", { x: 40, y: 18, size: 12, color: C.hot }), m.T("1920×1080 · 30 FPS", { x: CW - 170, y: 18, size: 12, color: C.dim }),
      s.T("What if I told you that", { x: 40, y: 64, size: 22 }),
      b.T("MOTION", { x: 40, y: 104, size: 62, weight: 800 }), b.T("GRAPHICS", { x: 40, y: 170, size: 62, weight: 800 }),
      s.T("like", { x: CW - 84, y: 248, size: 22, color: C.hot }),
      m.T("00:00:12 / 00:01:13", { x: 26, y: CH - 32, size: 12, color: C.dim }),
    ]);
    const tag = frame({ x: CX - 230, y: CY + 70, width: 190, height: 62, layout: "none", origin: "center", at: 0.25,
      animate: [{ property: "scale", keyframes: [{ at: 0, value: 0.4, easing: [0.34, 1.56, 0.64, 1] }, { at: 0.28, value: 1 }] }, { property: "rotation", keyframes: [{ at: 0, value: -14, easing: OUT }, { at: 0.3, value: -6 }] }] },
      [rect({ x: 0, y: 0, width: 190, height: 62, radius: 31, fill: C.hot }), b.T("THIS", { x: 26, y: 14, size: 28, weight: 800, color: C.black }), ctx.icon("arrow-down-right", { x: 136, y: 15, size: 32, color: C.black, strokeWidth: 3 })]);
    const DX = 960 - 190, DY = 760, ICONS = ["folder", "globe", "terminal", "app-window", "sliders-horizontal"], slot = (i) => ({ x: DX + 28 + i * 70, y: DY + 18 });
    const dock = appear(0.3, [rect({ x: DX, y: DY, width: 380, height: 72, radius: 18, fill: "#161719", strokeWidth: 1, strokeColor: "#ffffff1a" }),
      ...ICONS.map((n, i) => ctx.icon(n, { ...slot(i), size: 34, color: i === 1 ? C.ink : "#8d9095", strokeWidth: 1.8 }))]);
    const T = write(k, "can be rendered without even opening", { x: 520, y: 200, size: 36, times: [0.4, 0.55, 0.7, 1.4, 1.55, 1.7] });
    const A = write(k, "a browser?", { x: T.end + 36 * 0.27, y: 200, size: 36, color: C.dim, times: [2.85, 3.0] });
    const globe = { x: slot(1).x + 17, y: slot(1).y + 17 }, CLICK = 2.0;
    const win = frame({ x: 960 - 330, y: 300, width: 660, height: 400, layout: "none", at: 2.15, origin: "center",
      animate: [{ property: "scale", keyframes: [{ at: 0, value: 0.2, easing: [0.34, 1.4, 0.64, 1] }, { at: 0.3, value: 1 }] }] }, [
      thrown(frame({ x: 0, y: 0, width: 660, height: 400, layout: "none" }, [
        rect({ x: 0, y: 0, width: 660, height: 400, radius: 12, fill: "#1b1c1fee", strokeWidth: 1, strokeColor: "#ffffff22" }),
        ...[0, 1, 2].map((j) => rect({ x: 18 + j * 20, y: 16, width: 11, height: 11, radius: 6, fill: "#3b3d42" })),
        m.T("Browser", { x: 300, y: 12, size: 13, color: C.dim }), rect({ x: 0, y: 42, width: 660, height: 1, fill: "#ffffff14" }),
        m.T("INITIALIZING…", { x: 260, y: 190, size: 16, color: C.dim }),
        ...[0, 1, 2, 3, 4].map((j) => rect({ x: 30, y: 80 + j * 50, width: 150 - j * 14, height: 8, radius: 4, fill: "#2a2c30" })),
      ]), { x: 0, y: 0, w: 660, h: 400, at: 0.55, dur: 0.4, dx: 900, dy: 420, turn: 28 }),
    ]);
    const strike = { x: A.ends[0].start - 6, w: A.ends[1].x - A.ends[0].start - 6, y: 200 + 36 * 0.62 };
    shot(HIT.card, HIT.no, C.ground, [
      card, tag, dock, ...T.nodes, ...A.nodes,
      appear(CLICK + 0.02, [rect({ x: globe.x - 44, y: DY - 46, width: 88, height: 30, radius: 8, fill: "#25272b" }), k.T("Browser", { x: globe.x - 31, y: DY - 41, size: 15 })], { dur: 0.6 }),
      frame({ x: globe.x, y: globe.y, width: 1, height: 1, layout: "none", at: CLICK,
        animate: [{ property: "scale", keyframes: [{ at: 0, value: 0.4, easing: OUT }, { at: 0.4, value: 2 }] }, { property: "opacity", keyframes: [{ at: 0, value: 1, easing: OUT }, { at: 0.4, value: 0 }] }] },
        [rect({ x: -26, y: -26, width: 52, height: 52, radius: 26, fill: "#00000000", strokeWidth: 2, strokeColor: C.hot })]),
      win, k.draw(`M0 3 L${strike.w.toFixed(1)} 3`, { x: strike.x, y: strike.y, w: strike.w, h: 6, color: C.hot, width: 3, at: 3.4, dur: 0.3 }),
      dot([{ at: 0, x: CX - 230, y: CY + 100 }, { at: 0.3, x: CX - 230 + 190 + 12, y: CY + 100, move: 0.2 }, ...T.ends.map((d) => ({ ...d, at: d.t + 0.08 })),
        { at: CLICK, ...globe, move: 0.22, curve: GLIDE }, { at: 2.8, x: A.ends[0].start - 10, y: strike.y, move: 0.3, curve: GLIDE }, ...A.ends.map((d) => ({ ...d, at: d.t + 0.08 })),
        { at: 3.4, x: strike.x, y: strike.y, move: 0.15 }, { at: 3.7, x: strike.x + strike.w + 10, y: strike.y, move: 0.3, curve: [0.4, 0, 0.2, 1] }], { pulse: [0.3, CLICK] }),
    ], 1.05, { punches: [CLICK] });
  }
  // ---- 6. NO. on a white frame
  shot(HIT.no, HIT.not, C.paper, [slam("NO.", { x: 960 - b.width("NO.", 400, 800) / 2, y: 540 - 400 * 0.66, size: 400, color: C.black, from: 1.18 })], 1.05);
  // ---- 7. not a browser with extra steps: the chain loses its links
  {
    const PY = 300, NY = 500;
    const pillNo = [rect({ x: 600, y: PY - 2, width: 96, height: 46, radius: 23, fill: C.ink }), b.T("NO.", { x: 621, y: PY + 9, size: 20, weight: 800, color: C.black })];
    const N = write(k, "not headless Chrome with extra steps.", { x: 712, y: PY, size: 36, colors: [C.hot], times: [0.1, 0.45, 0.62, 0.8, 1.25, 1.4, 1.55] });
    const node = (label, x, lit) => [rect({ x, y: NY, width: label.length * 15 + 70, height: 56, radius: 28, fill: "#141517", strokeWidth: 1, strokeColor: lit ? "#ff4a1c88" : "#ffffff26" }),
      ...(lit ? [rect({ x: x + 22, y: NY + 24, width: 9, height: 9, radius: 5, fill: C.hot })] : []), k.T(label, { x: x + (lit ? 42 : 30), y: NY + 15, size: 22 })];
    const X1 = 640, X2 = 900, X3 = 1150, len = r3(HIT.burst - HIT.not);
    shot(HIT.not, HIT.burst, C.ground, [
      ...pillNo, ...N.nodes,
      appear(0.05, [...node("Script", X1, true), m.T("01 SCRIPT", { x: X1 + 4, y: NY - 30, size: 12, color: C.dim }), rect({ x: X1 + 160, y: NY + 28, width: X2 - X1 - 170, height: 1.5, fill: "#ffffff30" })]),
      thrown(frame({ x: 0, y: 0, width: 260, height: 100, layout: "none" }, [...node("Chrome", 0, false).map((n) => ({ ...n, y: n.y - NY + 30 })), m.T("02 BROWSER", { x: 4, y: 0, size: 12, color: C.dim }),
        rect({ x: 170, y: 58, width: X3 - X2 - 180, height: 1.5, fill: "#ffffff30" })]), { x: X2, y: NY - 30, w: 260, h: 100, at: 1.9, dur: 0.5, dx: 260, dy: 520, turn: 34 }),
      thrown(frame({ x: 0, y: 0, width: 220, height: 100, layout: "none" }, [k.T("Capture", { x: 0, y: 45, size: 22 }), m.T("03 CAPTURE", { x: 4, y: 0, size: 12, color: C.dim })]),
        { x: X3, y: NY - 30, w: 220, h: 100, at: 1.45, dur: 0.5, dx: 380, dy: 460, turn: 48 }),
      dot([{ at: 0, x: 960, y: 540 }, { at: 0.1, x: 712 - 14, y: PY + 24, move: 0.1 }, ...N.ends.map((d) => ({ ...d, at: d.t + 0.08 })),
        { at: 2.3, x: X1 + 26, y: NY + 28, move: 0.3, curve: GLIDE }, { at: r3(len - 0.05), x: 960, y: 540, move: 0.35, curve: GLIDE }], { pulse: [2.3] }),
    ], 1.02);
  }
  // ---- 8. the burst: "This is", and the name on a white frame on the next hit
  {
    const CX = 960, CY = 540, rays = 36, len = r3(HIT.name - HIT.burst);
    const I = write(k, "This is", { x: CX - 24 - k.width("This is", 34, 500), y: CY - 34 * 0.66, size: 34, times: [0.35, 0.75] });
    shot(HIT.burst, HIT.name, C.ground, [
      frame({ x: CX, y: CY, width: 1, height: 1, layout: "none", animate: [{ property: "rotation", keyframes: [{ at: 0, value: 0, easing: "linear" }, { at: r3(len - 0.05), value: 24 }] }] },
        Array.from({ length: rays }, (_, i) => {
          const ln = 60 + rnd() * 260, from = 50 + rnd() * 120, a = (i / rays) * 360 + rnd() * 6, d = rnd() * 0.3;
          return frame({ x: 0, y: 0, width: 1, height: 1, layout: "none",
            animate: [{ property: "rotation", keyframes: [{ at: 0, value: a }, { at: 0.01, value: a }] }, { property: "scaleX", keyframes: [{ at: 0, value: 0.2, easing: OUT }, { at: r3(0.25 + d), value: 1.3, easing: [0.5, 0, 0.5, 1] }, { at: r3(len - 0.05), value: 0.7 }] }] },
            [rect({ x: from, y: -0.8, width: ln, height: 1.6, fill: C.hot, opacity: 0.35 + rnd() * 0.5 })]);
        })),
      ...I.nodes,
      dot([{ at: 0, x: CX, y: CY }, { at: 0.01, x: CX, y: CY }], { r: 11, pulse: [0.05, 0.75] }),
    ], 1.08, { punches: [0.75] });
  }
  {
    const S = 250, w = b.width("ketara.", S, 800), x = 960 - w / 2, y = 540 - S * 0.62;
    shot(HIT.name, 24.0, C.hot, [
      k.rise("native motion engine", { x: 960 - k.width("native motion engine", 34, 500) / 2, y: y - 40, size: 34, color: C.black, at: 0.3 }),
      // the cut: a bar of light through the frame, and the name glitches in behind it
      slam("ketara.", { x, y, size: S, color: C.black, at: 0.08, from: 1.25 }),
      frame({ x: 960, y: 540, width: 1, height: 1, layout: "none",
        animate: [{ property: "rotation", keyframes: [{ at: 0, value: -9 }, { at: 0.01, value: -9 }] }, { property: "offsetX", keyframes: [{ at: 0, value: -2600, easing: [0.3, 0, 0.3, 1] }, { at: 0.4, value: 2600 }] }] }, [rect({ x: -1300, y: -14, width: 2600, height: 28, fill: C.black })]),
    ], 1.04);
  }

  // ======== the engine: what you write instead of a browser
  const still = (property, value) => ({ property, keyframes: [{ at: 0, value }, { at: 0.01, value }] });
  const big = (content, o) => slam(content, { x: o.cx != null ? o.cx - b.width(content, o.size, 800) / 2 : o.x, y: o.y ?? 540 - o.size * 0.66, size: o.size, color: o.color, at: o.at, from: o.from ?? 1.2 });
  const tick = (x, y, at, color = C.hot) => frame({ x, y, width: 26, height: 26, layout: "none", at: r3(at), origin: "center",
    animate: [{ property: "scale", keyframes: [{ at: 0, value: 0.2, easing: POP }, { at: 0.25, value: 1 }] }] }, [ctx.icon("check", { x: 0, y: 0, size: 24, color, strokeWidth: 3 })]);
  /** Lines written word by word, one word every `gap` from `at`: their nodes, and every word's end in order. */
  const lines = (kt, rows, o) => {
    const nodes = [], ends = []; let t = o.at;
    rows.forEach((row, i) => { const n = row.split(" ").length, L = write(kt, row, { ...o, y: o.y + i * o.lh, times: Array.from({ length: n }, (_, j) => r3(t + j * o.gap)) });
      t += n * o.gap; nodes.push(...L.nodes); ends.push(...L.ends); });
    return { nodes, ends };
  };
  /** A box of the old way or the new one: an icon in a rounded square and its name under it. */
  const station = (icon, label, x, y, o = {}) => {
    const S = 92, lit = o.lit;
    return [rect({ x, y, width: S, height: S, radius: 20, fill: lit ? "#2a130c" : "#151517", strokeWidth: lit ? 2 : 1, strokeColor: lit ? C.hot : "#ffffff22" }),
      ...(icon === "k." ? [b.T("k.", { x: x + 20, y: y + 18, size: 40, weight: 800, color: C.hot })] : [ctx.icon(icon, { x: x + 26, y: y + 26, size: 40, color: lit ? C.hot : "#b9b5ae", strokeWidth: 1.8 })]),
      m.T(String(o.n ?? "").padStart(2, "0"), { x: x + 8, y: y + 6, size: 11, color: lit ? C.hot : C.dim }),
      k.T(label, { x: x + S / 2 - k.width(label, 24, 500) / 2, y: y + S + 14, size: 24, color: lit ? C.ink : "#b9b5ae" })];
  };

  // ---- 9. instead of operating a browser: a page's devtools, keyframe by keyframe
  {
    const t0 = 24.0, len = r3(27.967 - t0), IN0 = 0.8;
    const I = write(s, "Instead of operating", { x: 160, y: 140, size: 44, mid: 0.6, times: [0.05, 0.25, 0.42] });
    const I2 = write(m, "A BROWSER,", { x: 164, y: 204, size: 22, mid: 0.6, times: [0.6, 0.72] });
    const PW = 1340, PH = 600, px = 300, py = 320, TX = 470, RY = 130, RH = 54, rows = 8;
    const keys = []; for (let r = 0; r < rows; r++) for (let j = 0; j < 5; j++) keys.push({ x: TX + 70 + j * 150 + ((r * 37) % 90), y: RY + r * RH + 24 });
    const clicks = [keys[7], keys[19], keys[31], keys[12]];
    const panel = frame({ x: px, y: py, width: PW, height: PH, layout: "none", origin: "center", at: IN0, motionBlur: BLUR,
      animate: [still("skewY", -4), { property: "rotation", keyframes: [{ at: 0, value: 9, easing: SNAP }, { at: 0.35, value: -3 }] },
        { property: "offsetY", keyframes: [{ at: 0, value: 700, easing: SNAP }, { at: 0.35, value: 0 }] },
        { property: "scale", keyframes: [{ at: 0, value: 0.8, easing: SNAP }, { at: 0.35, value: 1, easing: "linear" }, { at: r3(len - IN0 - 0.05), value: 1.07 }] }] }, [
      rect({ x: 0, y: 0, width: PW, height: PH, radius: 14, fill: "#141416", strokeWidth: 1, strokeColor: "#ffffff1c" }),
      rect({ x: 0, y: 0, width: PW, height: 46, radius: 14, fill: "#1c1c1f" }),
      ...[0, 1, 2].map((j) => rect({ x: 18 + j * 20, y: 17, width: 11, height: 11, radius: 6, fill: "#3b3b40" })),
      m.T("localhost:3000  ·  DevTools  ·  Animations", { x: 110, y: 14, size: 14, color: C.dim }),
      ...['<div class="stage">', '  <h1 class="title">', "    <span>C</span>", "    <span>U</span>", '  <svg class="wave">', '  <canvas id="gl">', "  <video src=…>", "</div>"]
        .map((t, i) => m.T(t, { x: 28, y: RY + i * RH + 14, size: 15, color: i === 1 ? C.ink : C.dim })),
      rect({ x: TX - 10, y: 60, width: 1, height: PH - 80, fill: "#ffffff14" }),
      ...Array.from({ length: rows }, (_, r) => rect({ x: TX + 20, y: RY + r * RH + 18, width: 820, height: 12, radius: 6, fill: "#222226" })),
      ...keys.map((kk) => frame({ x: kk.x, y: kk.y, width: 1, height: 1, layout: "none", animate: [still("rotation", 45)] }, [rect({ x: -6, y: -6, width: 12, height: 12, fill: "#5d5d63" })])),
      k.draw("M0 110 C 160 110 220 10 420 20 C 620 30 700 100 820 30", { x: TX + 20, y: 62, w: 840, h: 120, color: "#ffffff40", width: 2, at: 0.6, dur: 1.2 }),
      ...clicks.map((kk, i) => frame({ x: kk.x, y: kk.y, width: 1, height: 1, layout: "none", at: r3(0.8 + i * Q), origin: "center",
        animate: [still("rotation", 45), { property: "scale", keyframes: [{ at: 0, value: 2.2, easing: POP }, { at: 0.25, value: 1 }] }] }, [rect({ x: -8, y: -8, width: 16, height: 16, fill: C.hot })])),
      frame({ x: TX + 40, y: 60, width: 2, height: PH - 80, layout: "none", animate: [{ property: "offsetX", keyframes: [{ at: 0, value: 0, easing: "linear" }, { at: r3(len - IN0 - 0.05), value: 700 }] }] },
        [rect({ x: 0, y: 0, width: 2, height: PH - 80, fill: C.hot, opacity: 0.8 })]),
      dot([{ at: 0, x: PW - 60, y: 20 }, ...clicks.map((kk, i) => ({ at: r3(0.8 + i * Q), x: kk.x, y: kk.y, move: 0.3, curve: GLIDE }))], { pulse: clicks.map((_, i) => r3(0.8 + i * Q)) }),
    ]);
    const tail = write(k, "keyframe by keyframe by keyframe.", { x: 1080, y: 222, size: 26, color: C.dim, times: [2.0, 2.5, 2.62, 3.0, 3.12] });
    shot(t0, 27.967, C.ground, [...I.nodes, ...I2.nodes, panel, ...tail.nodes,
      dot([{ at: 0, x: 120, y: 166 }, ...I.ends.map((d) => ({ ...d, at: d.t + 0.08 })), ...I2.ends.map((d) => ({ ...d, at: d.t + 0.08 })),
        { at: IN0, x: px + PW - 60, y: py + 20, move: 0.2, curve: IN }], { until: 0.8 })], 1.04, { punches: [IN0] });
  }
  // ---- 10. you write it: a line of light opens into a field and the script is typed into it
  {
    const t0 = 27.967, FX = 430, FY = 500, FW = 1060, FH = 96, code = 'k.rise("CUT THROUGH THE NOISE", { at: 0.4 })', CS = 27, cx = FX + 170, typeAt = 0.6, typeDur = 1.3;
    const codeW = m.width(code, CS);
    const Wr = write(s, "Write what every frame should be.", { x: FX, y: 360, size: 50, mid: 0.6, times: [1.95, 2.1, 2.25, 2.4, 2.55, 2.7] });
    shot(t0, 31.167, C.ground, [
      frame({ x: 960, y: FY + FH / 2, width: 1, height: 1, layout: "none", duration: 0.5, animate: [{ property: "scaleX", keyframes: [{ at: 0, value: 0.02, easing: SNAP }, { at: 0.3, value: 1 }] },
        { property: "opacity", keyframes: [{ at: 0.3, value: 1, easing: OUT }, { at: 0.48, value: 0 }] }] }, [soft(560, 0.0001, 1), rect({ x: -560, y: -3, width: 1120, height: 6, radius: 3, fill: C.hot }), rect({ x: -560, y: -14, width: 1120, height: 28, radius: 14, fill: C.hot, opacity: 0.25 })]),
      frame({ x: FX, y: FY, width: FW, height: FH, layout: "none", origin: "center", at: 0.3, animate: [{ property: "scaleY", keyframes: [{ at: 0, value: 0.06, easing: POP }, { at: 0.3, value: 1 }] }] }, [
        rect({ x: 0, y: 0, width: FW, height: FH, radius: FH / 2, fill: "#141416", strokeWidth: 1.5, strokeColor: "#ff4a1c77" }),
        rect({ x: 22, y: 26, width: 118, height: 44, radius: 22, fill: C.hot }), m.T("film.js", { x: 40, y: 36, size: 20, color: C.black }),
        frame({ x: FW - 78, y: 24, width: 48, height: 48, layout: "none", at: snap(2.6, Q), origin: "center", animate: [{ property: "scale", keyframes: [{ at: 0, value: 0.3, easing: POP }, { at: 0.3, value: 1 }] }] },
          [rect({ x: 0, y: 0, width: 48, height: 48, radius: 24, fill: C.hot }), ctx.icon("arrow-up", { x: 12, y: 12, size: 24, color: C.black, strokeWidth: 2.6 })]),
      ]),
      m.type(code, { x: cx, y: FY + 32, size: CS, at: typeAt, dur: typeDur, caret: false, color: C.ink }),
      ...Wr.nodes,
      dot([{ at: 0, x: 960, y: FY + FH / 2 }, { at: typeAt, x: cx, y: FY + 50, move: 0.25 }, { at: r3(typeAt + typeDur), x: cx + codeW + 10, y: FY + 50, move: typeDur, curve: "linear" },
        ...Wr.ends.map((d) => ({ ...d, at: d.t + 0.08 })), { at: snap(2.8, Q), x: FX + FW - 54, y: FY + 48, move: 0.25, curve: GLIDE }], { pulse: [0.05, snap(2.8, Q)] }),
    ], 1.04, { punches: [snap(2.8, Q)] });
  }
  // ---- 11. nothing to capture: not a SINGLE DAMN THING, a word a half bar
  {
    const N = write(k, "Nothing to capture. Not a", { x: 960 - k.width("Nothing to capture. Not a", 40, 500) / 2 - 20, y: 500, size: 40, times: [0.05, 0.18, 0.3, 0.5, 0.62] });
    shot(31.167, 31.967, C.ground, [...N.nodes, dot([{ at: 0, x: 700, y: 527 }, ...N.ends.map((d) => ({ ...d, at: d.t + 0.06 }))], { pulse: [0.05] })], 1.04, { exit: false });
    shot(31.967, 32.767, C.ground, [s.T("a", { x: 270, y: 300, size: 110 }), big("SINGLE", { x: 260, y: 400, size: 300 })], 1.06, { exit: false });
    shot(32.767, 33.567, C.paper, [big("DAMN", { cx: 960, size: 380, color: C.black })], 1.06, { exit: false });
    const tw = b.width("THING.", 330, 800), tx = 960 - tw / 2;
    shot(33.567, 34.367, C.ground, [big("THING.", { x: tx, size: 330 }), dot([{ at: 0, x: tx + tw - 40, y: 540 + 330 * 0.42 }, { at: 0.01, x: tx + tw - 40, y: 540 + 330 * 0.42 }], { r: 12, pulse: [0.3] })], 1.05);
  }
  // ---- 12. for example: a brief typed into the script's card, its parts lit as they come
  {
    const t0 = 34.367, len = r3(40.767 - t0), CX = 220, CY = 330, CW = 980, CH = 470, SX = 1250, SW = 470;
    const rows = ["Make a 15-second film with", "kinetic type, shapes that morph,", "chrome 3D letters and one", "seamless camera."];
    const L = lines(k, rows, { x: 40, y: 120, size: 44, lh: 66, at: 0.9, gap: 0.2 });
    const hl = [[2, 2], [5, 6], [7, 9], [10, 12], [15, 16]];   // word ranges lit: 15-second, kinetic type, shapes that morph, chrome 3D letters, seamless camera
    const lit = hl.map(([a, z]) => ({ at: snap(L.ends[z].t + 0.22), x: L.ends[a].start - 8, y: L.ends[a].y - 44 * 0.5, w: L.ends[z].start + L.ends[z].w - L.ends[a].start + 16 }));
    const SPEC = [["clock", "DURATION", "00:15"], ["type", "TYPE", "KINETIC"], ["shapes", "SHAPES", "MORPH"], ["box", "3D", "CHROME"], ["video", "CAMERA", "ONE TAKE"]];
    const go = snap(5.5, Q);
    const card = frame({ x: CX, y: CY, width: CW, height: CH, layout: "none", origin: "center", motionBlur: BLUR,
      animate: [still("skewY", -3), { property: "rotation", keyframes: [{ at: 0, value: -12, easing: SNAP }, { at: 0.4, value: -2 }] }, { property: "offsetX", keyframes: [{ at: 0, value: -900, easing: SNAP }, { at: 0.4, value: 0 }] }] }, [
      rect({ x: 0, y: 0, width: CW, height: CH, radius: 18, fill: "#141416", strokeWidth: 1, strokeColor: "#ffffff22" }),
      b.T("ketara", { x: 34, y: 28, size: 20, weight: 800, color: C.ink }), rect({ x: 128, y: 34, width: 8, height: 8, radius: 4, fill: C.hot }), m.T("film.js", { x: 144, y: 30, size: 15, color: C.dim }),
      m.T("NEW FILM · 1920×1080 · 30 FPS", { x: CW - 330, y: 30, size: 14, color: C.dim }),
      ...lit.map((h) => frame({ x: h.x, y: h.y, width: h.w, height: 56, layout: "none", clip: true, at: h.at, reveal: { from: "left", duration: 0.22, easing: "house" } }, [rect({ x: 0, y: 0, width: h.w, height: 56, radius: 8, fill: C.hot, opacity: 0.85 })])),
      ...L.nodes,
      m.T("PROMPT · 124 CHARS", { x: 34, y: CH - 46, size: 13, color: C.dim }),
      frame({ x: CW - 230, y: CH - 78, width: 196, height: 54, layout: "none", origin: "center",
        animate: [{ property: "scale", keyframes: [{ at: 0, value: 1 }, { at: go - 0.02, value: 1, easing: SNAP }, { at: go + 0.06, value: 0.9, easing: POP }, { at: go + 0.4, value: 1 }] }] },
        [rect({ x: 0, y: 0, width: 196, height: 54, radius: 27, fill: C.hot }), k.T("Render", { x: 40, y: 13, size: 24, weight: 600, color: C.black }), ctx.icon("corner-down-left", { x: 140, y: 15, size: 24, color: C.black, strokeWidth: 2.4 })]),
      frame({ x: CW - 132, y: CH - 51, width: 1, height: 1, layout: "none", at: go, animate: [{ property: "scale", keyframes: [{ at: 0, value: 0.5, easing: OUT }, { at: 0.5, value: 3 }] }, { property: "opacity", keyframes: [{ at: 0, value: 1, easing: OUT }, { at: 0.5, value: 0 }] }] },
        [rect({ x: -40, y: -40, width: 80, height: 80, radius: 40, fill: "#00000000", strokeWidth: 2, strokeColor: C.hot })]),
      dot([{ at: 0, x: 40, y: 150 }, ...L.ends.map((d) => ({ ...d, at: r3(d.t + 0.08) })), { at: go, x: CW - 132, y: CH - 51, move: 0.4, curve: GLIDE }], { pulse: [...lit.map((h) => h.at), go] }),
    ]);
    const specs = frame({ x: SX, y: CY + 20, width: SW, height: CH - 20, layout: "none", at: 0.25, motionBlur: BLUR,
      animate: [still("skewY", -3), { property: "offsetX", keyframes: [{ at: 0, value: 800, easing: SNAP }, { at: 0.4, value: 0 }] }] }, [
      rect({ x: 0, y: 0, width: SW, height: CH - 20, radius: 18, fill: "#121214", strokeWidth: 1, strokeColor: "#ffffff1c" }),
      m.T("SPECS", { x: 28, y: 24, size: 14, color: C.dim }), m.count(5, { x: SW - 100, y: 22, w: 70, size: 14, from: 0, decimals: 0, suffix: " / 5", color: C.dim, at: lit[0].at - 0.25, dur: r3(lit[4].at - lit[0].at), easing: "linear" }),
      ...SPEC.flatMap(([icon, name, value], i) => {
        const y = 80 + i * 74, at = r3(lit[i].at - 0.25);
        return [frame({ x: 0, y, width: SW, height: 60, layout: "none", at, animate: [{ property: "opacity", keyframes: [{ at: 0, value: 0, easing: OUT }, { at: 0.1, value: 1 }] }, { property: "offsetX", keyframes: [{ at: 0, value: 60, easing: POP }, { at: 0.3, value: 0 }] }] }, [
          rect({ x: 16, y: 0, width: SW - 32, height: 58, radius: 12, fill: "#1d1d20" }),
          ...(icon === "shapes" ? [] : [ctx.icon(icon, { x: 32, y: 16, size: 26, color: C.hot, strokeWidth: 2 })]),
          m.T(name, { x: 78, y: 19, size: 16, color: C.ink }), m.T(value, { x: SW - 40 - m.width(value, 16), y: 19, size: 16, color: C.hot })])];
      }),
      k.shapes(["circle", "square", "triangle", "hexagon", "star", "flower"], { x: 45, y: 80 + 2 * 74 + 29, size: 28, colors: [C.hot], times: [lit[2].at - 0.2, lit[2].at + 0.4, lit[2].at + 1.0, lit[2].at + 1.6, lit[2].at + 2.2, lit[2].at + 2.8].map(r3), turn: 0.35, spin: 90, w: SW, h: CH }),
    ]);
    const F = write(s, "For example:", { x: CX + 10, y: CY - 96, size: 52, mid: 0.6, times: [0.05, 0.3] });
    shot(t0, 40.767, C.ground, [...F.nodes, card, specs], 1.05, { punches: [go, r3(37.567 - t0)] });
  }
  const SOLID = `
  mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
  float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
  float body(vec3 p) {
    vec3 q = p; q.xz *= rot(u_time * 0.9); q.xy *= rot(0.35); q.xz *= rot(q.y * 1.3 * u_grow);
    return mix(length(p) - 0.8, box(q, vec3(0.5, 0.92, 0.5), 0.14), u_grow);
  }
  float ring(vec3 p) { vec3 r = p; r.xy *= rot(0.45); r.yz *= rot(u_time * 1.1); return length(vec2(length(r.xz) - 1.45 * u_grow - 0.4, r.y)) - 0.04; }
  float map(vec3 p) { return min(min(body(p), ring(p)), p.y + 1.35); }
  vec3 normal(vec3 p) { vec2 e = vec2(0.0008, 0.0); return normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx))); }
  float shade(vec3 p, vec3 l) { float k = 1.0, d = 0.02; for (int i = 0; i < 40; i++) { float h = map(p + l * d); k = min(k, 10.0 * h / d); d += clamp(h, 0.02, 0.3); if (h < 0.001 || d > 6.0) break; } return clamp(k, 0.0, 1.0); }
  vec4 pixel(vec2 uv) {
    vec2 s = (uv - 0.5) * vec2(16.0 / 9.0, -1.0) * u_zoom;
    float a = 0.6 + u_time * 0.3;
    vec3 ro = vec3(5.4 * sin(a), 1.0, 5.4 * cos(a)), f = normalize(vec3(0.0, -0.15, 0.0) - ro), rt = normalize(cross(f, vec3(0.0, 1.0, 0.0))), up = cross(rt, f);
    vec3 rd = normalize(f * 1.9 + rt * s.x + up * s.y);
    vec3 sky = mix(vec3(0.027, 0.035, 0.05), vec3(0.07, 0.08, 0.15), clamp(s.y + 0.6, 0.0, 1.0));
    float d = 0.0, h = 1.0;
    for (int i = 0; i < 120; i++) { h = map(ro + rd * d); if (h < 0.0006 || d > 18.0) break; d += h; }
    if (d > 18.0) return vec4(sky, 1.0);
    vec3 p = ro + rd * d, n = normal(p), key = normalize(vec3(0.8, 0.7, 0.35)), rim = normalize(vec3(-0.7, 0.25, -0.65));
    vec3 hot = vec3(1.0, 0.48, 0.18), cool = vec3(0.36, 0.42, 1.0);
    float glow = exp(-ring(p) * 40.0);
    vec3 col;
    if (ring(p) < 0.004) col = hot * 2.2;
    else if (p.y < -1.345) {
      float sh = shade(p, key);
      col = vec3(0.02, 0.024, 0.04) * (0.35 + 0.65 * sh) + hot * 0.12 * exp(-length(p.xz) * 1.1) * sh;
      col = mix(col, sky, smoothstep(3.0, 10.0, d));
    } else {
      vec3 r = reflect(rd, n);
      vec3 env = mix(vec3(0.01, 0.012, 0.025), cool * 0.4, smoothstep(0.0, 0.9, r.y)) + hot * pow(max(dot(r, key), 0.0), 40.0) * 5.0;
      float sh = shade(p + n * 0.01, key), fre = pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
      col = vec3(0.7, 0.72, 0.8) * env + hot * pow(max(dot(n, key), 0.0), 3.0) * sh * 0.45 + cool * pow(max(dot(n, rim), 0.0), 3.0) * 0.8 + fre * cool * 0.6;
    }
    col += hot * glow * 0.25;
    col = col / (1.0 + col);
    return vec4(pow(col, vec3(0.4545)), 1.0);
  }`;
  // ---- 13. the script it wrote, built and rendered: frame 0 to 450 while you watch
  {
    const t0 = 40.767, len = r3(43.967 - t0), PX = 250, PY = 260, PW = 1420, PH = 560;
    const CODE = ['import { kit } from "./lib/kit.js";', "export default async (ctx) => {", '  const p = await ctx.project({ size: "1920x1080", fps: 30 });',
      '  k.rise("CUT THROUGH THE NOISE", { at: 0.4 });', '  p.shader(SOLID, { steps: 120 });   // real 3D', '  p.compose(chrome(title), { camera: "one take" });', "};"];
    const rend = snap(1.1, Q), done = snap(2.4, Q);
    shot(t0, 43.967, C.ground, [
      frame({ x: PX, y: PY, width: PW, height: PH, layout: "none", origin: "center", animate: [still("skewY", -2), { property: "scale", keyframes: [{ at: 0, value: 1, easing: "linear" }, { at: r3(len - 0.05), value: 1.08 }] }] }, [
        rect({ x: 0, y: 0, width: PW, height: PH, radius: 18, fill: "#121214", strokeWidth: 1, strokeColor: "#ffffff22" }),
        b.T("ketara", { x: 34, y: 26, size: 20, weight: 800 }), m.T("film.js  ·  BUILD  ·  RENDER", { x: 150, y: 28, size: 14, color: C.dim }),
        ...CODE.map((line, i) => m.T(String(i + 1), { x: 34, y: 90 + i * 46, size: 18, color: "#4a4844" })),
        ...CODE.map((line, i) => m.type(line, { x: 74, y: 90 + i * 46, size: 21, at: r3(0.05 + i * 0.14), dur: r3(Math.max(0.12, line.length * 0.004)), caret: false, color: i === 3 ? C.hot : C.ink })),
        rect({ x: 34, y: PH - 64, width: PW - 68, height: 6, radius: 3, fill: "#26262a" }),
        frame({ x: 34, y: PH - 64, width: PW - 68, height: 6, layout: "none", clip: true, at: rend, reveal: { from: "left", duration: r3(done - rend), easing: "linear" } }, [rect({ x: 0, y: 0, width: PW - 68, height: 6, radius: 3, fill: C.hot })]),
        m.T("rendering frames · no browser", { x: 34, y: PH - 42, size: 15, color: C.dim }),
        m.count(450, { x: PW - 300, y: PH - 44, w: 160, size: 16, from: 0, decimals: 0, prefix: "frame ", align: "right", at: rend, dur: r3(done - rend), easing: "linear" }),
        m.T("/ 450", { x: PW - 128, y: PH - 42, size: 16, color: C.dim }),
        // the preview: the film's 3D drawn live while the frames count up, the sphere growing into its body
        frame({ x: 940, y: 70, width: 440, height: 248, layout: "none", at: rend, origin: "center", animate: [{ property: "scale", keyframes: [{ at: 0, value: 0.3, easing: POP }, { at: 0.3, value: 1 }] }] }, [
          frame({ x: 0, y: 0, width: 440, height: 248, layout: "none", clip: true, effects: [{ kind: "shader", params: { glsl: SOLID, grow: 0, zoom: 1 } }],
            animate: [{ property: "effectParam", effectIndex: 0, effectParam: "grow", from: 0, to: 1, at: 0.2, duration: r3(done - rend - 0.2), easing: GLIDE }] }, [rect({ x: 0, y: 0, width: 440, height: 248, fill: "#000000" })]),
          rect({ x: 0, y: 0, width: 440, height: 248, radius: 0, fill: "#00000000", strokeWidth: 1, strokeColor: C.hot }),
          m.T("PREVIEW · REAL 3D · RAYMARCHED", { x: 0, y: -26, size: 13, color: C.hot })]),
        tick(PW - 74, PH - 46, done),
        dot([{ at: 0, x: 74, y: 102 }, ...CODE.map((line, i) => ({ at: r3(0.05 + i * 0.14 + Math.max(0.12, line.length * 0.004)), x: 74 + m.width(line, 21) + 8, y: 102 + i * 46, move: 0.12 })),
          { at: rend, x: 34, y: PH - 61, move: 0.2 }, { at: done, x: PW - 34, y: PH - 61, move: r3(done - rend), curve: "linear" }], { pulse: [done] }),
      ]),
      // done: the preview opens to the whole frame, the 3D drawn at full size
      frame({ x: 0, y: 0, width: W, height: H, layout: "none", at: done, origin: "center", animate: [
        { property: "scale", keyframes: [{ at: 0, value: 0.24, easing: GLIDE }, { at: 0.3, value: 1 }] },
        { property: "offsetX", keyframes: [{ at: 0, value: 450, easing: GLIDE }, { at: 0.3, value: 0 }] },
        { property: "offsetY", keyframes: [{ at: 0, value: -86, easing: GLIDE }, { at: 0.3, value: 0 }] }] }, [
        frame({ x: 0, y: 0, width: W, height: H, layout: "none", clip: true, effects: [{ kind: "shader", params: { glsl: SOLID, grow: 1, zoom: 2.2 } }] }, [rect({ x: 0, y: 0, width: W, height: H, fill: "#000000" })])]),
      // a bar of light wipes the frame on the way out
      frame({ x: 0, y: 0, width: W, height: H, layout: "none", at: r3(len - 0.42), animate: [{ property: "offsetX", keyframes: [{ at: 0, value: -W, easing: [0.5, 0, 0.3, 1] }, { at: 0.4, value: W }] }] },
        [rect({ x: 0, y: 690, width: W, height: 10, fill: C.hot }), rect({ x: 0, y: 660, width: W, height: 70, fill: C.hot, opacity: 0.25 }), rect({ x: W - 300, y: 620, width: 300, height: 150, radius: 75, fill: C.hot, opacity: 0.35 })]),
    ], 1.03, { exit: false });
  }
  // ---- 14. and this renders it completely native: four words, four half bars
  {
    shot(43.967, 44.767, C.paper, [big("AND", { x: 250, y: 150, size: 330, color: C.black }), big("THIS", { x: 250, y: 520, size: 330, color: C.black, at: 0.2 })], 1.06, { exit: false });
    const R = write(s, "renders it", { x: 520, y: 420, size: 170, mid: 0.6, times: [0.02, 0.3] });
    shot(44.767, 45.567, C.ground, [...R.nodes], 1.08, { exit: false });
    const S = 170, w = b.width("COMPLETELY", S, 800), x = 960 - w / 2;
    shot(45.567, 46.367, C.paper, [
      frame({ x: 0, y: 0, width: W, height: H, layout: "none", animate: [{ property: "offsetY", keyframes: [{ at: 0, value: 120, easing: OUT }, { at: 0.79, value: -60 }] }] },
        Array.from({ length: 9 }, (_, i) => b.T("COMPLETELY", { x, y: 540 - S * 0.66 + (i - 4) * S * 0.92, size: S, weight: 800, color: i === 4 ? C.black : "#dcd6cc" }))),
    ], 1.05, { exit: false });
    const NS = 300, nw = b.width("NATIVE.", NS, 800), nx = 960 - nw / 2, ny = 540 - NS * 0.66;
    const jitter = (dx) => ({ property: "offsetX", keyframes: [0, 0.06, 0.12, 0.18, 0.3, 0.45, 0.6].map((t, i) => ({ at: t, value: (i % 2 ? -1 : 1) * dx * (1 - t), easing: "hold" })).concat([{ at: 0.75, value: 0 }]) });
    shot(46.367, 47.167, C.hot, [
      footage("native", { dim: 0.3, trim: 1.5, from: 1.2, dur: 0.8 }),
      frame({ x: 0, y: 0, width: W, height: H, layout: "none", animate: [jitter(22)] }, [b.T("NATIVE.", { x: nx, y: ny, size: NS, weight: 800, color: "#ffd9cc" })]),
      frame({ x: 0, y: 0, width: W, height: H, layout: "none", animate: [jitter(-18)] }, [b.T("NATIVE.", { x: nx, y: ny, size: NS, weight: 800, color: "#5a0d00" })]),
      big("NATIVE.", { x: nx, y: ny, size: NS, color: C.ink, from: 1.1 }),
    ], 1.07, { exit: false });
  }
  // ---- 15. the output: chrome letters in a player, shattered on the hit, gathered into the next word
  {
    const t0 = 47.167, len = r3(53.567 - t0), PX = 160, PY = 110, PW = 1600, PH = 860, IW = PW - 40, IH = PH - 130;
    const CHROME = `vec4 pixel(vec2 uv) {
      vec4 s = texture(u_src, uv);
      float a = max(s.r, max(s.g, s.b));
      vec2 px = vec2(2.5 / ${IW}.0, 2.5 / ${IH}.0);
      float gy = texture(u_src, uv + vec2(0.0, px.y)).r - texture(u_src, uv - vec2(0.0, px.y)).r;
      float gx = texture(u_src, uv + vec2(px.x, 0.0)).r - texture(u_src, uv - vec2(px.x, 0.0)).r;
      float t = clamp((uv.y - u_top) / u_band, 0.0, 1.0);
      vec3 sky = mix(vec3(0.98, 0.97, 0.96), vec3(0.40, 0.41, 0.44), smoothstep(0.05, 0.52, t));
      vec3 ground = mix(vec3(0.08, 0.08, 0.09), vec3(0.86, 0.85, 0.83), smoothstep(0.52, 0.98, t));
      vec3 c = t < 0.52 ? sky : ground;
      float sweep = exp(-pow((uv.x - u_sweep + (uv.y - 0.5) * 0.5) * 7.0, 2.0));
      c += vec3(1.0, 0.86, 0.78) * sweep * 0.8 + vec3(1.0) * clamp(abs(gy) * 1.2 + abs(gx) * 0.5, 0.0, 1.0) * 0.45;
      return vec4(c * a, a);
    }`;
    // a chrome group: white text on nothing, drawn as polished metal between `top` and `top + band` (pixels of the inner frame)
    const chrome = (kids, top, band, o = {}) => frame({ x: 0, y: 0, width: IW, height: IH, layout: "none", ...(o.at != null ? { at: r3(o.at) } : {}), ...(o.until ? { duration: r3(o.until) } : {}),
      effects: [{ kind: "shader", params: { glsl: CHROME, top: top / IH, band: band / IH, sweep: -0.4 } }],
      animate: [{ property: "effectParam", effectIndex: 0, effectParam: "sweep", from: -0.4, to: 1.4, at: o.sweepAt ?? 0.1, duration: o.sweepDur ?? 1.1, easing: GLIDE }, ...(o.animate || [])] }, [frame({ x: 0, y: 0, width: IW, height: IH, layout: "none", clip: true }, kids)]);
    const word = (content, size, cy) => { const w = b.width(content, size, 800); return { x: IW / 2 - w / 2, y: cy - size * 0.66, w, size }; };
    const C1 = word("CUT", 280, IH / 2), T1 = word("THROUGH", 230, IH / 2), N1 = word("NOISE", 250, IH / 2);
    const letters = (content, at0, place, fn) => { let x = place.x; return [...content].map((ch, i) => { const cw = b.width(ch, place.size, 800), node = fn(ch, x, cw, i); x += cw; return node; }); };
    const stars = Array.from({ length: 90 }, () => { const sz = 1 + rnd() * 2.5; return rect({ x: rnd() * IW, y: rnd() * IH, width: sz, height: sz, radius: sz, fill: "#ffffff", opacity: 0.15 + rnd() * 0.5 }); });
    const SH = 3.2, NIN = snap(3.75, Q), BOTH = 5.2;
    const shards = Array.from({ length: 70 }, () => { const z = 8 + rnd() * 34, a = rnd() * Math.PI * 2, r = 400 + rnd() * 900;
      return thrown(ctx.path({ x: 0, y: 0, width: z, height: z, d: `M0 0 L${z} ${(z * (0.2 + rnd() * 0.5)).toFixed(1)} L${(z * rnd()).toFixed(1)} ${z}Z`, fill: rnd() < 0.5 ? "#e8e8ec" : "#8a8a92" }),
        { x: T1.x + rnd() * T1.w, y: T1.y + T1.size * (0.3 + rnd() * 0.8), w: z, h: z, at: r3(SH + rnd() * 0.06), dur: r3(0.9 + rnd() * 0.5), dx: Math.cos(a) * r, dy: Math.sin(a) * r, turn: (rnd() - 0.5) * 720 }); });
    const inner = [
      rect({ x: 0, y: 0, width: IW, height: IH, fill: "#050506" }), ...stars,
      // CUT, then THROUGH that stretches, shatters on the hit; NOISE gathered from its pieces; the whole line last
      chrome([frame({ x: 0, y: 0, width: IW, height: IH, layout: "none", origin: "center", animate: [{ property: "scale", keyframes: [{ at: 0, value: 1.5, easing: SNAP }, { at: 0.3, value: 1, easing: "linear" }, { at: 1.5, value: 0.94 }] }] },
        [b.T("CUT", { x: C1.x, y: C1.y, size: C1.size, weight: 800, color: "#ffffff" })])], C1.y + C1.size * 0.18, C1.size * 0.95, { until: 1.6 }),
      chrome([frame({ x: 0, y: 0, width: IW, height: IH, layout: "none", origin: "center", animate: [{ property: "scaleX", keyframes: [{ at: 0, value: 1, easing: GLIDE }, { at: 0.6, value: 1, easing: GLIDE }, { at: 1.3, value: 1.22 }] }] },
        letters("THROUGH", 0, T1, (ch, x, cw) => thrown(b.T(ch, { x: 0, y: 0, size: T1.size, weight: 800, color: "#ffffff" }), { x, y: T1.y, w: cw, h: T1.size * 1.3, at: r3(SH - 1.6 + rnd() * 0.05), dur: 0.7, dx: (x - IW / 2) * 2.2, dy: (rnd() - 0.5) * 900, turn: (rnd() - 0.5) * 300 })))],
        T1.y + T1.size * 0.18, T1.size * 0.95, { at: 1.6, until: 2.4, sweepAt: 0.2 }),
      ...shards,
      chrome(letters("NOISE", 0, N1, (ch, x, cw, i) => frame({ x, y: N1.y, width: cw + 20, height: N1.size * 1.3, layout: "none", origin: "center", motionBlur: BLUR,
        animate: [{ property: "offsetX", keyframes: [{ at: 0, value: (rnd() - 0.5) * 1400, easing: [0.2, 0.8, 0.2, 1] }, { at: r3(0.5 + i * 0.06), value: 0 }] },
          { property: "offsetY", keyframes: [{ at: 0, value: (rnd() - 0.5) * 900, easing: [0.2, 0.8, 0.2, 1] }, { at: r3(0.5 + i * 0.06), value: 0 }] },
          { property: "rotation", keyframes: [{ at: 0, value: (rnd() - 0.5) * 360, easing: [0.2, 0.8, 0.2, 1] }, { at: r3(0.5 + i * 0.06), value: 0 }] }] },
        [b.T(ch, { x: 0, y: 0, size: N1.size, weight: 800, color: "#ffffff" })])), N1.y + N1.size * 0.18, N1.size * 0.95, { at: NIN - 0.3, until: r3(BOTH - NIN + 0.3), sweepAt: 0.6 }),
      chrome([frame({ x: 0, y: 0, width: IW, height: IH, layout: "none", origin: "center", animate: [{ property: "scale", keyframes: [{ at: 0, value: 1.3, easing: SNAP }, { at: 0.3, value: 1, easing: "linear" }, { at: r3(len - BOTH - 0.05), value: 1.06 }] }] },
        [b.T("CUT THROUGH", { x: IW / 2 - b.width("CUT THROUGH", 120, 800) / 2, y: IH / 2 - 150, size: 120, weight: 800, color: "#ffffff" }),
          b.T("THE NOISE", { x: IW / 2 - b.width("THE NOISE", 120, 800) / 2, y: IH / 2 + 10, size: 120, weight: 800, color: "#ffffff" })])], IH / 2 - 130, 300, { at: BOTH, sweepAt: 0.05, sweepDur: 1.0 }),
      // what each part of it is, the way the player labels it
      appear(1.9, [rect({ x: T1.x - 30, y: T1.y - 10, width: 2, height: 30, fill: C.hot }), rect({ x: T1.x - 30, y: T1.y - 10, width: 30, height: 2, fill: C.hot }),
        rect({ x: T1.x + T1.w + 30, y: T1.y - 10, width: 2, height: 30, fill: C.hot }), rect({ x: T1.x + T1.w, y: T1.y - 10, width: 32, height: 2, fill: C.hot }),
        m.T("LETTERS · STRETCH", { x: T1.x - 30, y: T1.y - 40, size: 14, color: C.hot }), m.T("WITH 1.22×", { x: T1.x + T1.w - 80, y: T1.y - 40, size: 14, color: C.dim })], { dur: 1.25 }),
      appear(NIN, [rect({ x: IW - 380, y: IH - 230, width: 340, height: 180, radius: 10, fill: "#0e0e10", strokeWidth: 1, strokeColor: "#ffffff22" }),
        m.T("CAMERA · ONE CONTINUOUS MOVE", { x: IW - 362, y: IH - 214, size: 12, color: C.hot }),
        k.draw("M0 90 C 90 90 140 10 300 10", { x: IW - 360, y: IH - 170, w: 300, h: 100, color: C.hot, width: 2, at: 0.1, dur: 1.0 }),
        m.T("00:07.4 - 00:09.6 · EASE", { x: IW - 362, y: IH - 76, size: 12, color: C.dim })], { dur: r3(BOTH - NIN) }),
      // the flash out
      frame({ x: 0, y: 0, width: IW, height: IH, layout: "none", at: r3(len - 0.45), animate: [{ property: "opacity", keyframes: [{ at: 0, value: 0, easing: IN }, { at: 0.4, value: 1 }] }] }, [rect({ x: 0, y: 0, width: IW, height: IH, fill: "#ffffff" })]),
    ];
    shot(t0, 53.567, C.ground, [
      frame({ x: PX, y: PY, width: PW, height: PH, layout: "none", origin: "center", animate: [{ property: "scale", keyframes: [{ at: 0, value: 1.0, easing: "linear" }, { at: SH - 0.01, value: 1.03, easing: SNAP }, { at: SH + 0.08, value: 1.09, easing: OUT }, { at: SH + 0.5, value: 1.04, easing: "linear" }, { at: r3(len - 0.05), value: 1.1 }] }] }, [
        rect({ x: 0, y: 0, width: PW, height: PH, radius: 16, fill: "#0e0e10", strokeWidth: 1, strokeColor: "#ffffff22" }),
        rect({ x: 22, y: 25, width: 8, height: 8, radius: 4, fill: C.hot }), m.T("ketara_output.mp4", { x: 40, y: 20, size: 15, color: C.ink }), m.T("1920×1080 · 30 FPS · 00:15", { x: PW - 300, y: 20, size: 15, color: C.dim }),
        frame({ x: 20, y: 60, width: IW, height: IH, layout: "none", clip: true }, inner),
        rect({ x: 20, y: PH - 46, width: IW, height: 4, radius: 2, fill: "#26262a" }),
        frame({ x: 20, y: PH - 46, width: IW, height: 4, layout: "none", clip: true, reveal: { from: "left", duration: r3(len - 0.1), easing: "linear" } }, [rect({ x: 0, y: 0, width: IW, height: 4, fill: C.hot })]),
        ...[["LETTERS", 0.25], ["STRETCH", 0.42], ["CAMERA", 0.62], ["TRANSITION", 0.84]].map(([t, f]) => m.T(t, { x: 20 + IW * f, y: PH - 32, size: 12, color: C.dim })),
        m.count(450, { x: PW - 240, y: PH - 34, w: 130, size: 13, from: 0, decimals: 0, prefix: "FRAME ", align: "right", at: 0.001, dur: r3(len - 0.1), easing: "linear", color: C.dim }),
      ]),
    ], 1.0, { punches: [SH] });
  }
  // ---- 16. HOLY SH✦T.
  shot(53.567, 54.367, C.paper, [big("HOLY", { cx: 960, size: 380, color: C.black })], 1.06, { exit: false });
  {
    const S = 330, sh = b.width("SH", S, 800), tw = b.width("T.", S, 800), z = S * 0.78, total = sh + z + tw, x0 = 960 - total / 2, y = 540 - S * 0.66;
    shot(54.367, 55.967, C.hot, [
      footage("rocket", { dim: 0.3, trim: 1.0, dur: 1.6 }),
      big("SH", { x: x0, y, size: S, color: C.ink }),
      frame({ x: x0 + sh + z / 2, y: y + S * 0.66, width: 1, height: 1, layout: "none", origin: "center", at: 0.12,
        animate: [{ property: "rotation", keyframes: [{ at: 0, value: -90, easing: OUT }, { at: 1.4, value: 90 }] }, { property: "scale", keyframes: [{ at: 0, value: 0.1, easing: POP }, { at: 0.3, value: 1, easing: GLIDE }, { at: 0.8, value: 1.15, easing: GLIDE }, { at: 1.4, value: 1 }] }] },
        [ctx.path({ x: -z / 2, y: -z / 2, width: z, height: z, d: sparkle(z), fill: C.hot })]),
      big("T.", { x: x0 + sh + z, y, size: S, color: C.ink, at: 0.2 }),
    ], 1.06);
  }
  // ---- 17. the race: one film, rendered by a browser and by ketara (race.jsonl: the medians at 1080p)
  {
    const t0 = 55.967, len = r3(59.967 - t0), A = Q, SC = (3 * Q) / 4.1, LX = 330, LW = 1260;
    const lane = (y, name, note, secs, color, lit) => [
      k.T(name, { x: LX, y: y - 54, size: 28, weight: 600, color: lit ? C.ink : "#b9b5ae" }), m.T(note, { x: LX + k.width(name, 28, 600) + 18, y: y - 48, size: 16, color: C.dim }),
      rect({ x: LX, y, width: LW, height: 26, radius: 13, fill: "#1a1a1d" }),
      frame({ x: LX, y, width: LW * secs / 11.2, height: 26, layout: "none", clip: true, at: A, reveal: { from: "left", duration: r3(secs * SC), easing: "linear" } }, [rect({ x: 0, y: 0, width: LW, height: 26, radius: 13, fill: color })]),
      m.count(secs, { x: LX + LW + 24, y: y - 2, w: 160, size: 28, from: 0, decimals: 1, suffix: " s", at: A, dur: r3(secs * SC), easing: "linear", color: lit ? C.hot : C.ink }),
    ];
    const hd = write(k, "Same film. Same frames. Who's done first?", { x: LX, y: 230, size: 34, color: C.ink, times: [0.02, 0.12, 0.3, 0.4, 0.6, 0.72, 0.84] });
    const fin = r3(A + 4.1 * SC);
    shot(t0, 59.967, C.ground, [
      footage("car", { dim: 0.72, dur: 4 }),
      ...hd.nodes,
      ...lane(420, "Browser", "HEADLESS CHROME · CAPTURE · ENCODE", 11.2, "#5e5b57", false),
      ...lane(580, "ketara", "NATIVE · SKIA · NO BROWSER", 4.1, C.hot, true),
      tick(LX + LW * 4.1 / 11.2 + 14, 580, fin),
      big("2.8× FASTER.", { x: LX, y: 700, size: 150, color: C.hot, at: r3(fin + 0.15) }),
      ...write(m, "MEMORY 4.0 GB vs 1.6 GB", { x: LX, y: 900, size: 22, color: C.dim, times: [2.4, 2.55, 2.65, 2.75, 2.85, 2.95] }).nodes,
      dot([{ at: 0, x: 200, y: 250 }, ...hd.ends.map((d) => ({ ...d, at: d.t + 0.08 })), { at: A, x: LX, y: 593, move: 0.25 }, { at: fin, x: LX + LW * 4.1 / 11.2, y: 593, move: r3(fin - A), curve: "linear" }], { pulse: [fin] }),
    ], 1.04, { punches: [fin] });
  }
  // ---- 18. so instead of five steps, your workflow becomes four that never leave the script
  {
    const t0 = 59.967, len = r3(63.167 - t0), SY = 470, OLD = [["globe", "Browser"], ["braces", "DOM"], ["palette", "CSS"], ["video", "Capture"], ["film", "Encode"]];
    const NEW = [["k.", "ketara"], ["file-code", "Script"], ["cpu", "Build"], ["film", "Render"]], sweep = snap(1.75, Q), step = 240;
    const ox = (i) => 960 - (OLD.length * step - (step - 92)) / 2 + i * step, nx = (i) => 960 - (NEW.length * step - (step - 92)) / 2 + i * step;
    const L1 = write(m, "SO INSTEAD OF", { x: 180, y: 210, size: 24, times: [0.05, 0.15, 0.3] });
    const L2 = write(m, "YOUR WORKFLOW BECOMES", { x: 180, y: 210, size: 24, colors: [C.ink, C.ink, C.hot], times: [sweep + 0.25, sweep + 0.35, sweep + 0.5] });
    shot(t0, 63.167, C.ground, [
      frame({ x: 0, y: 0, width: W, height: H, layout: "none", duration: r3(sweep + 0.2) }, L1.nodes),
      ...L2.nodes,
      ...OLD.map(([icon, label], i) => frame({ x: 0, y: 0, width: W, height: H, layout: "none", at: r3(Q + i * Q / 2), duration: r3(sweep + 0.6 - Q - i * Q / 2) }, [
        thrown(frame({ x: 0, y: 0, width: 200, height: 160, layout: "none", animate: [{ property: "offsetY", keyframes: [{ at: 0, value: 50, easing: POP }, { at: 0.3, value: 0 }] }] }, [
          ...station(icon, label, 54, 0, { n: i + 1 }), ...(i < OLD.length - 1 ? [rect({ x: 158, y: 45, width: step - 104, height: 1.5, fill: "#ffffff30" })] : [])]),
          { x: ox(i) - 54, y: SY, w: 200, h: 160, at: r3(sweep - Q - i * Q / 2 + i * 0.05), dur: 0.5, dx: 200 + rnd() * 300, dy: 500 + rnd() * 300, turn: (rnd() - 0.3) * 80 })])),
      frame({ x: 0, y: 0, width: W, height: H, layout: "none", at: r3(sweep - 0.05), animate: [{ property: "offsetX", keyframes: [{ at: 0, value: -W, easing: [0.5, 0, 0.3, 1] }, { at: 0.4, value: W }] }] },
        [rect({ x: 0, y: SY + 44, width: W, height: 6, fill: C.hot }), rect({ x: 0, y: SY + 20, width: W, height: 54, fill: C.hot, opacity: 0.25 })]),
      ...NEW.map(([icon, label], i) => frame({ x: nx(i), y: SY, width: 200, height: 160, layout: "none", origin: "center", at: r3(sweep + Q / 2 + i * Q / 2),
        animate: [{ property: "scale", keyframes: [{ at: 0, value: 0.3, easing: POP }, { at: 0.3, value: 1 }] }] }, [...station(icon, label, 0, 0, { n: i + 1, lit: true }),
          ...(i < NEW.length - 1 ? [k.draw(`M0 2 L${step - 112} 2`, { x: 102, y: 44, w: step - 110, h: 4, color: C.hot, width: 2, at: 0.2, dur: 0.2 })] : [])])),
      dot([{ at: 0, x: 160, y: 222 }, ...L1.ends.map((d) => ({ ...d, at: d.t + 0.08 })), ...OLD.map((_, i) => ({ at: r3(Q + 0.07 + i * Q / 2), x: ox(i) + 46, y: SY - 30, move: 0.18 })),
        ...L2.ends.map((d) => ({ ...d, at: d.t + 0.08 })), ...NEW.map((_, i) => ({ at: r3(sweep + Q / 2 + 0.1 + i * Q / 2), x: nx(i) + 46, y: SY + 46, move: 0.2 })), { at: r3(len - 0.1), x: nx(3) + 150, y: SY + 46, move: 0.3 }],
        { pulse: NEW.map((_, i) => r3(sweep + Q / 2 + 0.1 + i * Q / 2)) }),
    ], 1.04, { punches: [sweep] });
  }
  // ---- 19. and this piece? its own frames on a strip
  {
    const t0 = 63.167, strip = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => p.add(`assets/strip/c${i}.mp4`))), TW = 400, TH = 225, G = 28;
    const Q = write(s, "And this piece?", { x: 960 - s.width("And this piece?", 56) / 2, y: 200, size: 56, mid: 0.6, times: [0.05, 0.22, 0.4] });
    shot(t0, 64.767, C.ground, [
      ...Q.nodes,
      frame({ x: 0, y: 430, width: W, height: TH + 80, layout: "none", animate: [{ property: "offsetX", keyframes: [{ at: 0, value: 500, easing: [0.2, 0.7, 0.3, 1] }, { at: 1.55, value: -560 }] }] },
        strip.map((f, i) => frame({ x: i * (TW + G), y: 0, width: TW, height: TH + 60, layout: "none", at: r3(0.1 + i * 0.06), animate: [{ property: "offsetY", keyframes: [{ at: 0, value: 80, easing: POP }, { at: 0.3, value: 0 }] }, { property: "opacity", keyframes: [{ at: 0, value: 0 }, { at: 0.08, value: 1 }] }] }, [
          ctx.media({ file: f, x: 0, y: 0, width: TW, height: TH, fit: "cover", radius: 10 }), rect({ x: 0, y: 0, width: TW, height: TH, radius: 10, fill: "#00000000", strokeWidth: 1, strokeColor: i === 3 ? C.hot : "#ffffff26" }),
          m.T(`0${i + 1} · ${["BLOWN AWAY", "THE QUESTION", "THIS FILM", "KETARA", "THE OUTPUT", "HOLY SH*T"][i]}`, { x: 4, y: TH + 14, size: 13, color: i === 3 ? C.hot : C.dim })]))),
      rect({ x: 958, y: 400, width: 3, height: TH + 70, fill: C.hot }),
      m.count(1.13, { x: 900, y: 362, w: 120, size: 16, from: 0, decimals: 2, prefix: "00:0", color: C.hot, align: "center", at: 0.05, dur: 1.5, easing: "linear" }),
    ], 1.05);
  }
  // ---- 20. from the first line to the final frame, along an arc the dot rides
  {
    const t0 = 64.767, len = r3(66.333 - t0), A = { x: 520, y: 640 }, Bp = { x: 1400, y: 640 }, c1 = { x: 620, y: 260 }, c2 = { x: 1300, y: 260 };
    const at = (u) => { const v = 1 - u; return { x: v ** 3 * A.x + 3 * v * v * u * c1.x + 3 * v * u * u * c2.x + u ** 3 * Bp.x, y: v ** 3 * A.y + 3 * v * v * u * c1.y + 3 * v * u * u * c2.y + u ** 3 * Bp.y }; };
    const go = Q, end = 3 * Q;
    const ride = Array.from({ length: 12 }, (_, i) => ({ ...at((i + 1) / 12), at: r3(go + ((i + 1) / 12) * (end - go)), move: r3((end - go) / 12), curve: "linear" }));
    const box = (x, label, sub, lit, t) => [rect({ x: x - 70, y: A.y - 42, width: 140, height: 84, radius: 8, fill: lit ? "#2a130c" : "#121214", strokeWidth: lit ? 2 : 1, strokeColor: lit ? C.hot : "#ffffff30" }),
      ...write(s, label, { x: x - 110, y: A.y + 62, size: 34, mid: 0.6, times: label.split(" ").map((_, i) => r3(t + i * 0.12)), color: lit ? C.ink : C.ink }).nodes, m.T(sub, { x: x - 106, y: A.y + 112, size: 12, color: C.dim })];
    shot(t0, 66.333, C.ground, [
      ...box(A.x, "from the first line", "00:00.00 · FRAME 001", false, 0.02),
      k.draw(`M${A.x} ${A.y} C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${Bp.x} ${Bp.y}`, { x: 0, y: 0, w: W, h: H, color: C.hot, width: 3, at: go, dur: r3(end - go) }),
      ...[["SCRIPT", 0.25], ["BUILD", 0.5], ["RENDER", 0.75]].flatMap(([t, u]) => { const q = at(u); return [appear(r3(go + u * (end - go)), [rect({ x: q.x - 5, y: q.y - 5, width: 10, height: 10, radius: 5, fill: C.hot }), m.T(t, { x: q.x - m.width(t, 14) / 2, y: q.y - 38, size: 14, color: C.ink })])]; }),
      appear(end, box(Bp.x, "to the final frame.", "01:12.77 · FRAME 2183", true, 0.0), { fade: 0.05 }),
      dot([{ at: 0, ...A }, { at: go, ...A }, ...ride], { pulse: [end], r: 9 }),
    ], 1.05, { punches: [end] });
  }
  // ---- 21. the drop: ONE on it, SCRIPT. when the song comes back from its first stop; that's it on the next two; the name
  {
    const t0 = 66.333, back = (g) => r3(MAP.gaps[g].to - t0);   // the song's stops after the drop end at 67.2, 67.6, 68.0, 68.6, 69.0
    const M = write(s, "Made with", { x: 960 - s.width("Made with", 48) / 2, y: 250, size: 48, mid: 0.6, times: [0.02, 0.2] });
    shot(t0, 67.6, C.ground, [...M.nodes, big("ONE", { cx: 960, y: 330, size: 300, color: C.hot, from: 1.15 }),
      frame({ x: 660, y: 680, width: 600, height: 110, layout: "none", at: back(0), origin: "center", animate: [{ property: "scale", keyframes: [{ at: 0, value: 0.4, easing: POP }, { at: 0.25, value: 1 }] }] }, [
        rect({ x: 0, y: 0, width: 600, height: 110, radius: 16, fill: "#141416", strokeWidth: 1, strokeColor: "#ffffff22" }), b.T("SCRIPT.", { x: 300 - b.width("SCRIPT.", 64, 800) / 2, y: 18, size: 64, weight: 800 })]),
    ], 1.06, { exit: false, punches: [back(0)] });
    const T = write(s, "That's it.", { x: 960 - s.width("That's it.", 80) / 2, y: 480, size: 80, mid: 0.6, times: [0.02, r3(back(2) - (67.6 - t0))] });
    const stop = r3(back(3) - (67.6 - t0));
    shot(67.6, 69.0, C.ground, [...T.nodes, dot([{ at: 0, x: 960, y: 600 }, ...T.ends.map((d) => ({ ...d, at: d.t + 0.08 })), { at: stop, x: T.ends[1].x - 6, y: T.ends[1].y + 8, move: 0.1 }], { pulse: [stop], r: 6 })], 1.05, { exit: false });
    const S = 230, w = b.width("ketara.", S, 800), x = 960 - w / 2, y = 470 - S * 0.66, sz = 24, gap = 26;
    const lw = m.width("write it", sz), Lw = write(m, "write it", { x: 960 - gap - lw, y: 640, size: sz, color: C.dim, times: [Q * 2, Q * 2.5] }),
      Rw = write(m, "render it", { x: 960 + gap, y: 640, size: sz, color: C.dim, times: [Q * 3, Q * 3.5] });
    shot(69.0, DUR, C.ground, [ footage("dawn", { dim: 0.55, dur: 3.7, from: 1.15 }),
      big("ketara.", { x, y, size: S, color: C.ink, from: 1.15 }),
      ...Lw.nodes, ...Rw.nodes,
      ...write(m, "github.com/breslavsky/ketara · MIT", { x: 960 - m.width("github.com/breslavsky/ketara · MIT", 18) / 2, y: 980, size: 18, color: C.dim, times: [Q * 5, Q * 5, Q * 5.5] }).nodes,
      // the dot leaves the name's full stop and comes to rest small between the two halves of the line
      dot([{ at: 0, x: x + w - 30, y: y + S * 0.95 }, { at: 0.01, x: x + w - 30, y: y + S * 0.95 }, { at: Q * 2, x: 960, y: 640 + sz * 0.62, move: Q * 1.5, curve: GLIDE }], { pulse: [Q * 2], r: 5 }),
    ], 1.03, { exit: false });
  }
  // ---- compose: a field of dots under everything, the shots, the bet's clock over them, the look
  const ROWS = Math.ceil((H + DUR * 45) / 96) + 1;
  p.compose(frame({ x: 0, y: 0, width: W, height: H, layout: "none" }, [frame({ x: 0, y: 0, width: W, height: ROWS * 96, layout: "none",
    animate: [{ property: "offsetY", keyframes: [{ at: 0, value: 0, easing: "linear" }, { at: r3(DUR - 0.01), value: -DUR * 45 }] }] },
    Array.from({ length: 20 * ROWS }, (_, i) => rect({ x: 48 + (i % 20) * 96, y: 36 + Math.floor(i / 20) * 96, width: 3, height: 3, radius: 1.5, fill: "#ffffff1e" })))]), { at: 0, dur: DUR, name: "field" });
  for (const { from, to, node } of shots) p.compose(node, { at: from, dur: r3(to - from) });
  // the bet's clock: a minute and a half, counting down from the first word (01:30.00 at 0.8 s), stopped by the name: won
  const START = 0.8, WON = 69.0, left = (t) => 90 - (t - START);
  const SEG = [[START, START + 20, "01:", 30, 10], [START + 20, START + 30, "01:0", 9.999, 0], [START + 30, WON, "00:", 59.999, left(WON)]];
  const clock = SEG.map(([a, z, prefix, from, to]) => frame({ x: 0, y: 0, width: W, height: H, layout: "none", at: r3(a), duration: r3(z - a) },
    [m.count(r3(to), { x: W - 230, y: 58, w: 170, size: 22, from, decimals: 2, prefix, align: "right", color: C.ink, at: 0.001, dur: r3(z - a - 0.002), easing: "linear" })]));
  const shown = left(WON).toFixed(2);
  const won = frame({ x: 0, y: 0, width: W, height: H, layout: "none", at: WON }, [m.T(`00:${shown}`, { x: W - 60 - m.width(`00:${shown}`, 22), y: 58, size: 22, color: C.hot }),
    frame({ x: W - 200, y: 96, width: 140, height: 36, layout: "none", at: 0.5, origin: "center", animate: [{ property: "scale", keyframes: [{ at: 0, value: 2.4, easing: SNAP }, { at: 0.2, value: 1 }] }, still("rotation", -6)] },
      [rect({ x: 0, y: 0, width: 140, height: 36, radius: 6, fill: C.hot }), m.T("BET WON", { x: 24, y: 8, size: 17, color: C.black })])]);
  const CH = [[0, "01", "THE BET"], [24.0, "02", "THE ENGINE"], [47.167, "03", "THE OUTPUT"], [55.967, "04", "THE PROOF"], [66.333, "05", "THAT'S IT"]];
  p.compose(frame({ x: 0, y: 0, width: W, height: H, layout: "none" }, [
    rect({ x: 40, y: 34, width: 250, height: 36, radius: 8, fill: "#0b0b0dcc" }), rect({ x: W - 250, y: 30, width: 210, height: 64, radius: 8, fill: "#0b0b0dcc" }),
    ...CH.map(([a, n, t], i) => frame({ x: 0, y: 0, width: W, height: H, layout: "none", at: r3(a + 0.001), duration: r3((CH[i + 1]?.[0] ?? DUR) - a - 0.002) },
      [m.T(n, { x: 56, y: 44, size: 14, color: C.hot }), m.T(t, { x: 88, y: 44, size: 14, color: C.ink })])),
    m.T("BET · 01:30", { x: W - 175, y: 36, size: 13, color: C.dim }), ...clock, won,
  ]), { at: 0, dur: DUR, name: "hud" });
  // the drop: a short white flash
  p.compose(frame({ x: 0, y: 0, width: W, height: H, layout: "none", animate: [{ property: "opacity", keyframes: [{ at: 0, value: 0.75, easing: OUT }, { at: 0.14, value: 0 }] }] },
    [rect({ x: 0, y: 0, width: W, height: H, fill: "#ffffff" })]), { at: 66.333, dur: 0.15, name: "flash" });
  p.compose(k.grade({ grain: { amount: 0.05 }, bloom: { threshold: 0.95, radius: 36, intensity: 0.6 } }), { at: 0, dur: DUR, name: "grade" });
  p.cut(await p.add("assets/audio/steve.m4a"), { at: 0, dur: DUR });
};
