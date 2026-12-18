// One dot: a vertical film in which the engine introduces itself, carried from the first frame to the last by one red
// dot (a grain of sand, the dot over an i, a full stop, a slider's knob, a toggle, a chart's pen, a pixel). Shot by
// shot in BRIEF.md. Every move stands on the beats of the track (minimal-tech-promo of the music library, 110 BPM).
import fs from "node:fs";
import { kit } from "./lib/kit.js";
import { loadTypeface } from "../../engine/src/typeface.mjs";

export default async (ctx) => {
  const { rect, frame, path } = ctx;
  const W = 1080, H = 1920, FPS = 30;
  const BPM = 110, FIRST = 0.297, BEAT = 60 / BPM;
  const b = (n) => +(FIRST + n * BEAT).toFixed(3);
  const T = 31.4;
  const C = { paper: "#ebeae6", ink: "#121212", red: "#ec2b24", dark: "#0d0d0d", white: "#f2f1ee", grey: "#8a8a86", line: "#c4c3bd", card: "#1b1b1b", rule: "#2c2c2c" };
  const p = await ctx.project({ size: `${W}x${H}`, fps: FPS, background: C.paper });
  const FONT = "assets/fonts/geist/geist-all-normal.woff2";
  const sans = await p.add(FONT);
  const k = kit(ctx, { font: sans, weight: 700, ink: C.ink, accent: C.red, muted: C.grey, frame: { w: W, h: H } });
  const face = await loadTypeface(fs.readFileSync(FONT));

  // ---- curves and small tools
  const POP = [0.34, 1.56, 0.64, 1], OUT = [0.16, 1, 0.3, 1], IN = [0.55, 0, 0.9, 0.4], GLIDE = [0.65, 0, 0.35, 1], SNAP = [0.2, 0, 0, 1];
  const BLUR = { samples: 8, shutter: 0.6 };
  const r3 = (v) => +(+v).toFixed(3);
  const keys = (list) => list.map(([at, value, easing]) => ({ at: r3(at), value, ...(easing ? { easing } : {}) }));
  const box = (x, y, w, h, kids, o = {}) => frame({ x, y, width: w, height: h, layout: "none", ...o }, kids);
  const life = (at, dur, kids, o = {}) => box(0, 0, W, H, kids, { at: r3(at), duration: r3(dur), ...o });
  const disc = (cx, cy, r, fill, o = {}) => rect({ x: cx - r, y: cy - r, width: 2 * r, height: 2 * r, radius: r, fill, ...o });

  // Geist's metrics, measured from the font: baseline below the top of a text box, x-height, a stem's width
  const M = face.shapeRun("x", { size: 1000 }), ASC = 0.56 + (M.ascent - M.descent) / 2000;   // the baseline below a k.T box's top (line height 1.12)
  const XH = 0.536, STEM = { 400: 0.085, 500: 0.1, 600: 0.12, 700: 0.15 };
  /** Where the dot over a dotless ı stands: o.x is the ı's left edge, o.y the top of its text box. */
  const idot = (x, y, size, weight = 700) => ({ x: x + k.width("ı", size, weight) / 2, y: y + size * ASC - size * (XH + 0.19), r: size * STEM[weight] * 0.62 });
  /** The places of a line's letters: each letter's left edge, measured as the kit measures. */
  const places = (kt, content, size, weight) => { let x = 0; return [...content].map((ch) => { const at = x; x += kt.width(ch, size, weight); return { ch, x: at, w: kt.width(ch, size, weight) }; }); };

  /** A line made of its letters, each in its own box so it can leave alone. o: x, y, size, weight, color, at (they rise
   *  through a mask, one after another), out (they drop out, one after another), kt (the kit of another font). */
  const letters = (content, o) => {
    const kt = o.kt ?? k, size = o.size, weight = o.weight ?? 700, hgt = size * 1.32;
    return places(kt, content, size, weight).filter((l) => l.ch !== " ").map((l, i) => {
      const ky = [[0, o.at != null ? hgt : 0]];
      if (o.at != null) { const a = r3(o.at + i * (o.stagger ?? 0.025)); ky.push([a, hgt, OUT], [a + (o.dur ?? 0.38), 0]); }
      if (o.out != null) { const a = r3(Math.max(ky.at(-1)[0] + 0.01, o.out + i * (o.outStagger ?? 0.02))); ky.push([a, 0, IN], [a + 0.22, hgt * 1.05]); }
      if (ky.length === 1) ky.push([0.01, ky[0][1]]);
      const glyph = box(0, 0, l.w + size * 0.3, hgt, [kt.T(l.ch, { x: 0, y: 0, size, weight, color: o.color ?? C.ink })], { motionBlur: BLUR, animate: [{ property: "offsetY", keyframes: keys(ky) }] });
      return box(o.x + l.x, o.y, l.w + size * 0.3, hgt, [glyph], { clip: true });
    });
  };

  /** A line whose letters are thrown out: each turns and flies off, blurred by its speed. */
  const thrown = (content, o) => {
    const kt = o.kt ?? k, size = o.size, weight = o.weight ?? 700;
    return places(kt, content, size, weight).filter((l, n) => l.ch !== " " && n !== o.skip).map((l, i) => {
      const a = r3(o.out + i * 0.012), z = r3(a + 0.2), sx = ((i * 37) % 7 - 3) * size * 0.25, sy = (o.up ? -1 : 1) * size * (0.9 + ((i * 13) % 5) * 0.15);
      return box(o.x + l.x, o.y, l.w + size * 0.3, size * 1.32, [kt.T(l.ch, { x: 0, y: 0, size, weight, color: o.color ?? C.white })], { origin: "center", motionBlur: BLUR,
        animate: [{ property: "offsetX", keyframes: keys([[0, 0], [a, 0, IN], [z, sx]]) }, { property: "offsetY", keyframes: keys([[0, 0], [a, 0, IN], [z, sy]]) },
          { property: "rotation", keyframes: keys([[0, 0], [a, 0, IN], [z, ((i % 2) ? 1 : -1) * 40]]) }, { property: "opacity", keyframes: keys([[0, 1], [a + 0.1, 1, IN], [z, 0]]) }] });
    });
  };

  /** A word's letters rising into place one by one, blurred by their speed: a new word arriving. */
  const arrive = (content, o) => {
    const kt = o.kt ?? k, size = o.size, weight = o.weight ?? 700;
    return places(kt, content, size, weight).filter((l, n) => l.ch !== " " && n !== o.skip).map((l, i) => {
      const a = r3(o.at + i * 0.02);
      return box(o.x + l.x, o.y, l.w + size * 0.3, size * 1.32, [kt.T(l.ch, { x: 0, y: 0, size, weight, color: o.color ?? C.white })], { origin: "center", motionBlur: BLUR,
        animate: [{ property: "offsetY", keyframes: keys([[0, size * 0.8], [a, size * 0.8, OUT], [a + 0.3, 0]]) }, { property: "opacity", keyframes: keys([[0, 0], [a, 0, OUT], [a + 0.08, 1]]) },
          { property: "scale", keyframes: keys([[0, 0.7], [a, 0.7, POP], [a + 0.3, 1]]) }] });
    });
  };

  /** The dot on its way: moves [{ at, x, y, move, curve, hop }] in its scene's seconds, the first where it starts; a move
   *  takes `move` seconds and ends on `at`; `hop` lifts it on an arc. o.r its radius, o.squash times it lands. */
  const dot = (moves, o = {}) => {
    const kx = [], ky = [], lift = [];
    moves.forEach((mv, i) => {
      if (!i) { kx.push({ at: 0, value: mv.x }); ky.push({ at: 0, value: mv.y }); lift.push({ at: 0, value: 0 }); return; }
      const last = kx.at(-1).at, start = r3(Math.max(last + 0.005, mv.at - (mv.move ?? 0.25))), prev = moves[i - 1], end = r3(Math.max(mv.at, start + 0.01));
      if (start > last + 0.004) { kx.push({ at: start, value: prev.x }); ky.push({ at: start, value: prev.y }); }
      kx.at(-1).easing = mv.curve ?? GLIDE; ky.at(-1).easing = mv.curve ?? GLIDE;
      kx.push({ at: end, value: mv.x }); ky.push({ at: end, value: mv.y });
      if (mv.hop) { const mid = r3((start + end) / 2); lift.push({ at: start, value: 0, easing: OUT }, { at: mid, value: -mv.hop, easing: IN }, { at: end, value: 0 }); }
    });
    if (lift.length === 1) lift.push({ at: 0.01, value: 0 });
    const r = o.r ?? 22, sq = [{ at: 0, value: 1 }];
    for (const t of o.squash ?? []) if (t > sq.at(-1).at + 0.05) sq.push({ at: r3(t - 0.01), value: 1, easing: OUT }, { at: r3(t + 0.05), value: 1.35, easing: OUT }, { at: r3(t + 0.3), value: 1 });
    if (sq.length === 1) sq.push({ at: 0.01, value: 1 });
    const sy = sq.map((s) => ({ ...s, value: s.value === 1 ? 1 : 2 - s.value }));
    return box(0, 0, 1, 1, [box(0, 0, 1, 1, [box(0, 0, 1, 1, [disc(0, 0, r, C.red)], { animate: [{ property: "scaleX", keyframes: sq }, { property: "scaleY", keyframes: sy }] })],
      { animate: [{ property: "offsetY", keyframes: lift }] })],
    { motionBlur: { samples: 10, shutter: 0.8 }, ...(o.at != null ? { at: o.at } : {}), ...(o.until ? { duration: o.until } : {}),
      animate: [{ property: "offsetX", keyframes: kx }, { property: "offsetY", keyframes: ky }, ...(o.scale ? [{ property: "scale", keyframes: keys(o.scale) }] : [])] });
  };
  /** A thin ring that opens around the dot when it lands: the eye is sent there. */
  const ring = (x, y, at, color = C.red, r = 70) => box(x - r, y - r, 2 * r, 2 * r, [rect({ x: 0, y: 0, width: 2 * r, height: 2 * r, radius: r, fill: "#00000000", strokeColor: color, strokeWidth: 2 })],
    { at: r3(at), duration: 0.6, origin: "center", animate: [{ property: "scale", keyframes: keys([[0, 0.4, OUT], [0.55, 1.25]]) }, { property: "opacity", keyframes: keys([[0, 0.5, OUT], [0.55, 0]]) }] });

  // ---- the hourglass: a figure 8 of two rings touching at the waist, red sand in it
  const HG = { rt: 78, rb: 78, sw: 50 };
  /** The 8 around its waist (0, 0): o.sand = [[t, topShare, bottomShare]]; o.stream: [from, to] the grains fall. */
  const hourglass = (o = {}) => {
    const { rt, rb, sw } = HG, kids = [];
    const bulb = (cy, r, shares, top) => {
      const inner = r - sw / 2;
      const levels = (o.sand ?? [[0, 0, 0.55]]).map(([t, a, z]) => [t, (top ? a : z)]);
      // the sand: a block resting on the bulb's floor, as tall as its share of the bulb
      const ys = levels.map(([t, s], i) => [t, 2 * inner * (1 - s), i < levels.length - 1 ? GLIDE : null]);
      if (top && o.slosh) { ys[0] = [0, -2 * inner * (1 - levels[0][1]), IN]; }
      const sand = rect({ x: 0, y: 0, width: 2 * inner, height: 2 * inner, fill: C.red, animate: [{ property: "offsetY", keyframes: keys(ys) }] });
      kids.push(box(-inner, cy - inner, 2 * inner, 2 * inner, [sand], { clip: true, radius: inner }));
      kids.push(rect({ x: -r, y: cy - r, width: 2 * r, height: 2 * r, radius: r, fill: "#00000000", strokeColor: C.ink, strokeWidth: sw }));
    };
    bulb(-rt, rt, null, true);
    bulb(rb, rb, null, false);
    if (o.stream) {
      const [from, to] = o.stream, inner = rb - sw / 2;
      const grains = [];
      for (let t = from, i = 0; t < to; t += 0.028, i++) {
        const dx = ((i * 29) % 9 - 4) * 1.6, fall = r3(0.32 + ((i * 7) % 5) * 0.03), s = 6 + (i * 11) % 6;
        grains.push(box(inner + dx - s / 2, 0, s, s * 1.8, [rect({ x: 0, y: 0, width: s, height: s * 1.8, radius: s / 2, fill: C.red })],
          { at: r3(t), duration: fall, motionBlur: BLUR, animate: [{ property: "offsetY", keyframes: keys([[0, -6, IN], [fall, inner * 1.9]]) }] }));
      }
      kids.push(box(-inner, 0, 2 * inner, 2 * rb, grains, { clip: true }));
    }
    return kids;
  };

  const composed = [];
  const scene = (from, to, bg, kids, push = 1.02) => composed.push({ from: r3(from), to: r3(to), node: k.scene(kids, { w: W, h: H, bg, dur: r3(to - from), push }) });

  // =========================================================================================================
  // 1. 0 → b(4): "2.8×", the 8 an hourglass that flips and pours; then the camera dives through its waist.
  const S1 = b(4);
  const NUM = 440, NY = 620;                                         // the number's size and the top of its line
  const two = "2.", wTwo = k.width(two, NUM, 600), wX = k.width("×", NUM, 600), w8 = 2 * HG.rb + HG.sw + 10;
  const NX = Math.round((W - (wTwo + w8 + wX + 30)) / 2);
  const WAIST = { x: NX + wTwo + w8 / 2, y: NY + NUM * ASC - 2 * HG.rb - HG.sw / 2 + 2 };   // the 8 stands on the line's baseline
  const FLIP = [0.18, 0.62];
  const numberNodes = (o) => [
    k.T(two, { x: NX, y: NY, size: NUM, weight: 600, color: C.ink }),
    k.T("×", { x: NX + wTwo + w8 + 30, y: NY, size: NUM, weight: 600, color: C.ink }),
    k.T("faster than a browser", { x: NX + 6, y: NY + NUM * 1.06, size: 64, weight: 600, color: C.ink }),
    ...o,
  ];
  // the flip: the 8 with its sand in the bottom bulb turns half a turn; then an 8 standing still pours
  const flipping = box(WAIST.x - 300, WAIST.y - 300, 600, 600, [box(300, 300, 1, 1, hourglass({ sand: [[0, 0, 0.5]] }))],
    { duration: FLIP[1], origin: "center", motionBlur: BLUR, animate: [{ property: "rotation", keyframes: keys([[0, 0], [FLIP[0], 0, GLIDE], [FLIP[1], 180]]) }] });
  // after the flip the sand stands at the top of the upper bulb, slides to its floor and pours
  const pouring = box(WAIST.x, WAIST.y, 1, 1, hourglass({ slosh: true, sand: [[0, 0.5, 0], [0.16, 0.5, 0], [0.4, 0.46, 0.04], [S1 - FLIP[1], 0.2, 0.3]], stream: [0.2, S1] }), { at: FLIP[1] });
  const DIVE = [1.86, S1];
  const s1world = box(WAIST.x - 3000, WAIST.y - 3000, 6000, 6000, [box(3000 - WAIST.x, 3000 - WAIST.y, W, H, numberNodes([flipping, pouring]))],
    { origin: "center", animate: [
      { property: "scale", keyframes: keys([[0, 1], [DIVE[0], 1.05, IN], [DIVE[1], 26]]) },
      { property: "offsetX", keyframes: keys([[0, 0], [DIVE[0], 0, IN], [DIVE[0] + 0.3, W / 2 - WAIST.x]]) },
      { property: "offsetY", keyframes: keys([[0, 0], [DIVE[0], 0, IN], [DIVE[0] + 0.3, H / 2 - WAIST.y]]) },
      { property: "blur", keyframes: keys([[0, 0], [DIVE[0] + 0.1, 0, IN], [DIVE[1], 14]]) }] });
  // the one grain that is the dot: it leaves the stream at the waist and falls toward the frame's middle
  const s1dot = dot([{ x: W / 2, y: H / 2 }, { at: S1 - DIVE[0], x: W / 2, y: H / 2 + 50, move: 0.5, curve: IN }], { at: DIVE[0] + 0.05, r: 22, scale: [[0, 0.3, OUT], [0.3, 1]] });
  scene(0, S1, C.paper, [s1world, s1dot], 1.0);

  // =========================================================================================================
  // 2. b(4) → b(9): "Hi" rises under the falling dot, which lands on its i; then "Hi, I'm / ketara." and the dot
  // travels to the full stop.
  const S2 = b(9), D2 = r3(S2 - S1);
  const HI = 300, hiW = k.width("Hı", HI, 700), hiX = Math.round((W - hiW) / 2), hiY = 1000;
  const hiDot = idot(hiX + k.width("H", HI, 700), hiY, HI);
  const LS = 150, LX = 110, L1 = 780, L2 = L1 + LS * 1.18;
  const smallDot = idot(LX + k.width("H", LS, 700), L1, LS);
  const kW = k.width("ketara", LS, 700), stop = { x: LX + kW + LS * 0.13, y: L2 + LS * ASC - LS * STEM[700] * 0.62 * 1.05, r: LS * STEM[700] * 0.62 };
  const hiBig = box(0, 0, W, H, [box(hiX, hiY, hiW + HI, HI * 1.32, [k.T("Hı", { x: 0, y: 0, size: HI, weight: 700, color: C.ink })], { motionBlur: BLUR,
    animate: [{ property: "offsetY", keyframes: keys([[0, 520, OUT], [0.34, 0], [0.84, 0, GLIDE], [1.08, L1 - hiY], [2.26, L1 - hiY, IN], [2.48, L1 - hiY + 120]]) },
      { property: "offsetX", keyframes: keys([[0, 0], [0.84, 0, GLIDE], [1.08, LX - hiX]]) }, { property: "scale", keyframes: keys([[0, 1], [0.84, 1, GLIDE], [1.08, LS / HI]]) },
      { property: "opacity", keyframes: keys([[0, 1], [2.3, 1, IN], [2.46, 0]]) }] })]);
  const lineHi = letters(", I'm", { x: LX + k.width("Hı", LS, 700), y: L1, size: LS, at: 0.98, out: 2.3 });
  const lineK = letters("ketara", { x: LX, y: L2, size: LS, at: 1.14, out: 2.32 });
  const s2dot = dot([
    { x: W / 2, y: H / 2 + 50 },
    { at: 0.32, x: hiDot.x, y: hiDot.y, move: 0.3, curve: IN },
    { at: 1.08, x: smallDot.x, y: smallDot.y, move: 0.24 },
    { at: b(7) - S1, x: stop.x, y: stop.y, move: 0.4, hop: 220 },
    { at: D2, x: stop.x, y: stop.y },
  ], { r: hiDot.r, squash: [0.32, b(7) - S1], scale: [[0, 1], [0.84, 1, GLIDE], [1.08, smallDot.r / hiDot.r]] });
  scene(S1, S2, C.paper, [hiBig, ...lineHi, ...lineK, s2dot, ring(hiDot.x, hiDot.y, 0.33), ring(stop.x, stop.y, b(7) - S1 + 0.01, C.red, 50)]);

  // =========================================================================================================
  // 3. b(9) → b(18): "I draw" drawn as its outlines with their anchor points, filled; "type" rises; both become a
  // header, and seven fonts follow one a beat, the dot a full stop doing a new trick in each.
  const S3 = b(18), D3 = r3(S3 - S2);
  const DS = 170, DX = 110, DY = 760;
  /** A line's outlines as path data in the pixels of a box at its own top-left (y down), and its anchor points. */
  const outline = (content, size, weight) => {
    const run = face.shapeRun(content, { size, axes: { wght: weight } }), base = size * ASC, s = run.scale, out = [], anchors = [];
    for (const g of run.glyphs) {
      if (!g.path) continue;
      const nums = g.path.match(/[MLQCZ]|-?[\d.]+(?:e-?\d+)?/g);
      let d = "", op = "", buf = [];
      const flush = () => { if (!op) return; for (let i = 0; i < buf.length; i += 2) buf[i] = r3(g.x + buf[i] * s), buf[i + 1] = r3(base - buf[i + 1] * s); d += op + buf.join(" ");
        if (buf.length >= 2) anchors.push([buf.at(-2), buf.at(-1)]); buf = []; };
      for (const t of nums) { if (/[MLQCZ]/.test(t)) { flush(); op = t; if (t === "Z") { d += "Z"; op = ""; } } else buf.push(+t); }
      flush();
      out.push(d);
    }
    return { d: out, anchors, w: run.advance };
  };
  const drawn = outline("I draw", DS, 700);
  const HEAD = { x: 80, y: 120, s: 0.34 }, SHRINK = [r3(b(11) - S2), r3(b(11) - S2 + 0.4)];
  const OUTLINE_AT = 0.05, OUTLINE_DUR = 0.75, FILL_AT = 0.72;
  const outlines = drawn.d.map((d) => path({ x: 0, y: 0, width: drawn.w + 40, height: DS * 1.32, d, stroke: { width: 3, color: C.red, cap: "round" }, draw: 0,
    animate: [{ property: "drawProgress", keyframes: keys([[0, 0], [OUTLINE_AT, 0, GLIDE], [OUTLINE_AT + OUTLINE_DUR, 1]]) }, { property: "opacity", keyframes: keys([[0, 1], [FILL_AT + 0.15, 1, OUT], [FILL_AT + 0.4, 0]]) }] }));
  const fills = drawn.d.map((d) => path({ x: 0, y: 0, width: drawn.w + 40, height: DS * 1.32, d, fill: C.ink, animate: [{ property: "opacity", keyframes: keys([[0, 0], [FILL_AT, 0, OUT], [FILL_AT + 0.2, 1], [SHRINK[0], 1, GLIDE], [SHRINK[1], 0]]) }] }));
  const points = drawn.anchors.filter((_, i) => i % 2 === 0).map(([x, y], i, all) => box(x - 7, y - 7, 14, 14, [rect({ x: 0, y: 0, width: 14, height: 14, fill: C.paper, strokeColor: C.red, strokeWidth: 2.5 })],
    { origin: "center", animate: [{ property: "scale", keyframes: keys([[0, 0], [r3(OUTLINE_AT + (FILL_AT - 0.2 - OUTLINE_AT) * i / all.length), 0, POP], [r3(OUTLINE_AT + (FILL_AT - 0.2 - OUTLINE_AT) * i / all.length + 0.2), 1], [FILL_AT + 0.1, 1, IN], [FILL_AT + 0.3, 0]]) }] }));
  // the header: the two lines shrink into the top left, "I draw" turning grey
  const header = (kids, at = 0, shrink = SHRINK) => box(DX, DY, 900, 500, [box(0, 0, 900, 500, kids, { animate: [] })],
    { animate: [{ property: "scale", keyframes: keys([[0, 1], [shrink[0], 1, GLIDE], [shrink[1], HEAD.s]]) },
      { property: "offsetX", keyframes: keys([[0, 0], [shrink[0], 0, GLIDE], [shrink[1], HEAD.x - DX]]) },
      { property: "offsetY", keyframes: keys([[0, 0], [shrink[0], 0, GLIDE], [shrink[1], HEAD.y - DY]]) }], ...(at ? { at } : {}) });
  const greyDraw = box(0, 0, drawn.w + 40, DS * 1.32, [k.T("I draw", { x: 0, y: 0, size: DS, weight: 700, color: C.grey })],
    { animate: [{ property: "opacity", keyframes: keys([[0, 0], [SHRINK[0], 0, GLIDE], [SHRINK[1], 1]]) }] });
  const typeWord = letters("type", { x: 0, y: DS * 1.12, size: DS * 1.6, at: 0.62 });
  const s3header = header([box(0, 0, drawn.w + 40, DS * 1.32, [...outlines, ...fills, ...points]), greyDraw, ...typeWord]);
  // under the header: what this part is about
  const sub = (content, at, color = C.grey) => box(HEAD.x, HEAD.y + 205, 900, 60, [k.rise(content, { x: 0, y: 0, size: 40, weight: 500, color, at: 0 })], { at: r3(at) });

  // the seven fonts, one a beat
  const FONTS = [
    { file: "assets/fonts/fraunces/fraunces-all-italic.woff2", name: "Fraunces", word: "Fraunces", note: "serif · italic", w: 400 },
    { file: "assets/fonts/unbounded/unbounded-all-normal.woff2", name: "Unbounded", word: "Unbounded", note: "wide · variable", w: 700 },
    { file: "assets/fonts/geist-mono/geist-mono-all-normal.woff2", name: "Geist Mono", word: "render()", note: "mono · code", w: 500 },
    { file: "assets/fonts/bricolage-grotesque/bricolage-grotesque-all-normal.woff2", name: "Bricolage", word: "Bricolage", note: "grotesque", w: 700 },
    { file: "assets/fonts/cairo/cairo-all-normal.woff2", name: "Cairo", word: "عربي", note: "Arabic · right to left", w: 700 },
  ];
  for (const f of FONTS) { f.k = kit(ctx, { font: await p.add(f.file), weight: f.w, ink: C.ink, accent: C.red, muted: C.grey, frame: { w: W, h: H } }); f.face = await loadTypeface(fs.readFileSync(f.file)); }
  const SLOT0 = r3(b(12) - S2), SLOT = BEAT, WORD_Y = 880, BOX_W = 860;
  const fontNodes = [], fontDot = [];
  const guides = box(0, 0, W, H, [
    rect({ x: 0, y: WORD_Y + 40, width: W, height: 2, fill: C.line }), rect({ x: 0, y: WORD_Y + 200, width: W, height: 2, fill: C.line }),
    rect({ x: 0, y: WORD_Y + 280, width: W, height: 2, fill: C.line }), rect({ x: W / 2, y: WORD_Y - 120, width: 2, height: 560, fill: C.line }),
    rect({ x: W / 2 - 260, y: WORD_Y - 100, width: 520, height: 520, radius: 260, fill: "#00000000", strokeColor: C.line, strokeWidth: 2 }),
  ], { at: SLOT0 - 0.05, duration: r3(D3 - SLOT0 + 0.05), animate: [{ property: "opacity", keyframes: keys([[0, 0, OUT], [0.2, 1]]) }] });
  FONTS.forEach((f, i) => {
    const at = r3(SLOT0 + i * SLOT), arabic = /\p{Script=Arabic}/u.test(f.word);
    const size = Math.min(230, Math.floor(f.k.fit(f.word, BOX_W, 230))), run = f.face.shapeRun(f.word, { size, axes: { wght: f.w } }), ww = Math.ceil(run.ink.right - ([...f.word].length - 1) * size * 0.04);   // where its ink ends, with the kit's letter spacing
    const x = Math.round((W - ww - (arabic ? 0 : size * 0.22)) / 2), y = WORD_Y + 240 - size * ASC;
    fontNodes.push(box(0, 0, W, H, [
      box(x, y, ww + size, size * 1.4, [f.k.T(f.word, { x: 0, y: 0, size, weight: f.w, color: C.ink })], { origin: "center",
        animate: [{ property: "scale", keyframes: keys([[0, 1.12, SNAP], [0.25, 1]]) }] }),
      k.T(`0${i + 1}`, { x: 80, y: 1500, size: 56, weight: 700, color: C.ink }),
      k.T(`${f.name} · ${f.note}`, { x: 190, y: 1510, size: 40, weight: 500, color: C.grey }),
    ], { at, duration: r3(SLOT) }));
    fontDot.push({ at, x: arabic ? x - 22 - size * 0.06 : x + ww + 22 + size * 0.06, y: WORD_Y + 240 - size * 0.08, size });
  });
  // the dot: it rides the outline's pen, then it is each font's full stop, arriving each time in another way
  const pen = drawn.anchors.filter((_, i) => i % 3 === 0).slice(0, 10);
  const final = { x: W / 2, y: WORD_Y + 160 };
  const tricks = fontDot.flatMap((d, i) => {
    const there = { x: d.x, y: d.y };
    switch (i % 6) {
      case 0: return [{ at: d.at, x: d.x, y: d.y - 360, move: 0.05 }, { at: d.at + 0.22, ...there, move: 0.2, curve: IN }];
      case 1: return [{ at: d.at + 0.16, ...there, move: 0.16, curve: OUT }];
      case 2: return [{ at: d.at + 0.12, ...there, move: 0.12, hop: 160 }];
      case 3: return [{ at: d.at + 0.2, ...there, move: 0.2, curve: OUT }];
      case 4: return [{ at: d.at + 0.14, ...there, move: 0.14, hop: 240 }];
      default: return [{ at: d.at + 0.2, ...there, move: 0.2, curve: OUT }];
    }
  });
  const DISC_AT = r3(SLOT0 + FONTS.length * SLOT);
  const s3dot = dot([
    { x: stop.x, y: stop.y },
    ...pen.map(([x, y], i) => ({ at: r3(OUTLINE_AT + 0.08 + i * OUTLINE_DUR / pen.length), x: DX + x, y: DY + y, move: OUTLINE_DUR / pen.length })),
    { at: FILL_AT + 0.3, x: DX + drawn.w + 30, y: DY + DS * ASC - 20, move: 0.25 },
    ...tricks,
    { at: DISC_AT + 0.22, ...final, move: 0.22 },
    { at: D3, ...final },
  ], { r: 22, squash: fontDot.map((d) => d.at + 0.22),
    scale: [[0, smallDot.r / 22], [0.3, 1], [DISC_AT + 0.1, 1, POP], [DISC_AT + 0.36, 7.2], [D3 - 0.18, 7.2, GLIDE], [D3, 1.4]] });
  scene(S2, S3, C.paper, [guides, s3header, sub("Ten families, any script", SHRINK[1] - 0.05), ...fontNodes, s3dot]);

  // =========================================================================================================
  // 4. b(18) → b(27): the disc shrinks into a toggle's knob; the toggle turns the film dark (a black disc grows out of
  // it); "interfaces": a settings card built around the dot, its radius, a count with its chart, Render; the camera
  // pulls back to a wall of screens; every screen leaves its dot, and the dots fly together into one.
  const S4 = b(27), D4 = r3(S4 - S3);
  const TG = { w: 150, h: 84, x: W / 2 - 75, y: WORD_Y + 160 - 42 };
  const DARK = [0.28, 0.62];
  // the header, now white, swaps its word
  const swapHead = (from, to, at, colorFrom, colorTo, kids = []) => box(HEAD.x, HEAD.y, 900, 300, [box(0, 0, 900, 300, [
    box(0, 0, 900, DS * 1.32, [k.T("I draw", { x: 0, y: 0, size: DS, weight: 700, color: C.grey })]),
    ...letters(from, { x: 0, y: DS * 1.12, size: DS * 1.6, color: colorFrom, out: at }),
    ...letters(to, { x: 0, y: DS * 1.12, size: DS * 1.6, color: colorTo, at: at + 0.12 }),
    ...kids,
  ], { animate: [{ property: "scale", keyframes: keys([[0, HEAD.s], [0.01, HEAD.s]]) }] })]);
  // the card, built around the toggle once it is dark: its corners round as the radius slider moves
  const CW = 720, CH = 860, CX = (W - CW) / 2, CY = 560;
  const rr = (w, h, r) => { r = Math.max(0.01, r); const c = r * 0.5523;
    return `M${r} 0L${w - r} 0C${w - r + c} 0 ${w} ${r - c} ${w} ${r}L${w} ${h - r}C${w} ${h - r + c} ${w - r + c} ${h} ${w - r} ${h}L${r} ${h}C${r - c} ${h} 0 ${h - r + c} 0 ${h - r}L0 ${r}C0 ${r - c} ${r - c} 0 ${r} 0Z`; };
  const SLIDE = [1.25, 1.85], COUNT = [2.05, 2.95], PRESS = 3.2, PULL = [3.45, 4.15], BURST = [4.3, 4.78];
  const radius = (w, h, r0, r1, o = {}) => path({ x: o.x ?? 0, y: o.y ?? 0, width: w, height: h, d: rr(w, h, r0), morphTo: rr(w, h, r1), fill: o.fill,
    animate: [{ property: "morphProgress", keyframes: keys([[0, 0], [SLIDE[0], 0, GLIDE], [SLIDE[1], 1]]) }] });
  const PAD = 56, ROW = 120, SL = { x: PAD, y: 300, w: CW - 2 * PAD };
  const chart = []; for (let i = 0; i <= 24; i++) { const u = i / 24; chart.push([u, 1 - (0.08 + 0.78 * Math.pow(u, 1.6) + 0.06 * Math.sin(u * 9))]); }
  const CHART = { x: PAD, y: 560, w: CW - 2 * PAD, h: 150 };
  const chartD = "M" + chart.map(([u, v]) => `${r3(u * CHART.w)} ${r3(v * CHART.h)}`).join("L");
  const cardBody = box(CX, CY, CW, CH, [
    radius(CW, CH, 0, 56, { fill: C.card }),
    k.T("Dark mode", { x: PAD, y: 78, size: 44, weight: 600, color: C.white }),
    rect({ x: PAD, y: 190, width: CW - 2 * PAD, height: 2, fill: C.rule }),
    k.T("Radius", { x: PAD, y: 222, size: 36, weight: 600, color: C.white }),
    k.count(64, { x: CW - PAD - 120, y: 222, size: 36, weight: 600, color: C.grey, w: 120, align: "right", at: SLIDE[0], dur: SLIDE[1] - SLIDE[0], easing: "draw" }),
    rect({ x: SL.x, y: SL.y - 3, width: SL.w, height: 6, radius: 3, fill: C.rule }),
    box(SL.x, SL.y - 3, SL.w, 6, [rect({ x: 0, y: 0, width: SL.w, height: 6, radius: 3, fill: C.white })], { clip: true, animate: [] , reveal: undefined }),
    k.T("Frames rendered", { x: PAD, y: 380, size: 32, weight: 500, color: C.grey }),
    k.count(2183, { x: PAD, y: 420, size: 110, weight: 700, color: C.white, at: COUNT[0], dur: COUNT[1] - COUNT[0], easing: "draw" }),
    box(CHART.x, CHART.y, CHART.w, CHART.h + 10, [path({ x: 0, y: 0, width: CHART.w, height: CHART.h, d: chartD, stroke: { width: 5, color: C.white, cap: "round" }, draw: 0,
      animate: [{ property: "drawProgress", keyframes: keys([[0, 0], [COUNT[0], 0, [0.45, 0, 0.25, 1]], [COUNT[1], 1]]) }] })]),
    box(PAD, CH - 150, CW - 2 * PAD, 96, [
      radius(CW - 2 * PAD, 96, 0, 48, { fill: C.white }),
      box(0, 0, CW - 2 * PAD, 96, [radius(CW - 2 * PAD, 96, 0, 48, { fill: C.red })], { at: PRESS, origin: "center", animate: [{ property: "scale", keyframes: keys([[0, 0.6, POP], [0.3, 1]]) }, { property: "opacity", keyframes: keys([[0, 0, OUT], [0.08, 1]]) }] }),
      box(0, 0, CW - 2 * PAD, 96, [k.T("Render", { x: 0, y: 22, w: CW - 2 * PAD, size: 40, weight: 700, color: C.ink, align: "center" })], { duration: PRESS }),
      box(0, 0, CW - 2 * PAD, 96, [k.T("Render", { x: 0, y: 22, w: CW - 2 * PAD, size: 40, weight: 700, color: C.white, align: "center" })], { at: PRESS }),
    ], { origin: "center", animate: [{ property: "scale", keyframes: keys([[0, 1], [PRESS - 0.02, 1, OUT], [PRESS + 0.06, 0.94, OUT], [PRESS + 0.3, 1]]) }] }),
  ], { origin: "center", animate: [{ property: "scale", keyframes: keys([[0, 0.9], [0.7, 0.9, OUT], [1.05, 1], [BURST[0], 1, IN], [BURST[0] + 0.15, 0.001]]) }, { property: "opacity", keyframes: keys([[0, 0], [0.7, 0, OUT], [0.85, 1]]) }] });
  // the slider's white fill follows the knob: a bar scaled from its left
  const sliderFill = box(CX + SL.x, CY + SL.y - 3, SL.w, 6, [rect({ x: 0, y: 0, width: SL.w, height: 6, radius: 3, fill: C.white })],
    { animate: [{ property: "scaleX", keyframes: keys([[0, 0.001], [SLIDE[0], 0.001, GLIDE], [SLIDE[1], 1]]) }, { property: "opacity", keyframes: keys([[0, 1], [BURST[0], 1, IN], [BURST[0] + 0.1, 0]]) }] });
  const black = box(TG.x + TG.w - TG.h / 2 - 2400, TG.y + TG.h / 2 - 2400, 4800, 4800, [disc(2400, 2400, 2400, C.dark)], { origin: "center", at: DARK[0],
    animate: [{ property: "scale", keyframes: keys([[0, 0.004, IN], [DARK[1] - DARK[0], 1]]) }] });
  // the toggle: a grey pill on paper whose knob is the dot; once dark it moves to the card's first row
  const tgOn = { x: CX + CW - PAD - TG.w, y: CY + 70 };
  const toggle = box(TG.x, TG.y, TG.w, TG.h, [
    rect({ x: 0, y: 0, width: TG.w, height: TG.h, radius: TG.h / 2, fill: "#d6d5d0" }),
    box(0, 0, TG.w, TG.h, [rect({ x: 0, y: 0, width: TG.w, height: TG.h, radius: TG.h / 2, fill: C.rule })], { animate: [{ property: "opacity", keyframes: keys([[0, 0], [DARK[0], 0, OUT], [DARK[0] + 0.2, 1]]) }] }),
    disc(TG.w - TG.h / 2, TG.h / 2, TG.h / 2 - 10, C.white, { at: 1.0, animate: [{ property: "scale", keyframes: keys([[0, 0, POP], [0.2, 1]]) }] }),
  ], { at: 0.0, origin: "center", animate: [
    { property: "scale", keyframes: keys([[0, 0.2, POP], [0.22, 1]]) },
    { property: "offsetX", keyframes: keys([[0, 0], [0.75, 0, GLIDE], [1.0, tgOn.x - TG.x]]) },
    { property: "offsetY", keyframes: keys([[0, 0], [0.75, 0, GLIDE], [1.0, tgOn.y - TG.y]]) }, { property: "opacity", keyframes: keys([[0, 1], [BURST[0], 1, IN], [BURST[0] + 0.12, 0]]) }] });
  // the wall of screens the card turns out to be one of
  const TILE = { w: CW, h: CH, gx: 90, gy: 90 }, COLS = 9, ROWS = 11;
  const tiles = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const dc = c - (COLS - 1) / 2, dr = r - (ROWS - 1) / 2;
    if (dc === 0 && dr === 0) continue;
    const x = CX + dc * (TILE.w + TILE.gx), y = CY + dr * (TILE.h + TILE.gy), v = (r * 7 + c * 3) % 5, kids = [rect({ x: 0, y: 0, width: TILE.w, height: TILE.h, radius: 56, fill: C.card })];
    const dotAt = [[TILE.w - 130, 120], [140, 470], [TILE.w / 2, 300], [TILE.w - 200, 640], [180, 180]][v];
    if (v === 0) kids.push(rect({ x: 60, y: 90, width: 360, height: 50, radius: 12, fill: "#3a3a3a" }), rect({ x: 60, y: 200, width: 600, height: 24, radius: 12, fill: C.rule }), ...[0, 1, 2, 3].map((i) => rect({ x: 60 + i * 150, y: 600 - i * 70, width: 100, height: 160 + i * 70, radius: 14, fill: "#3a3a3a" })));
    if (v === 1) kids.push(rect({ x: 60, y: 90, width: 600, height: 300, radius: 30, fill: "#2f2f2f" }), ...[0, 1, 2].map((i) => rect({ x: 60, y: 450 + i * 90, width: 600 - i * 140, height: 34, radius: 17, fill: C.rule })), rect({ x: 60, y: 720, width: 600, height: 80, radius: 40, fill: C.white }));
    if (v === 2) kids.push(rect({ x: 210, y: 80, width: 300, height: 600, radius: 50, fill: "#2f2f2f" }), rect({ x: 60, y: 730, width: 600, height: 70, radius: 35, fill: "#3a3a3a" }));
    if (v === 3) kids.push(...[0, 1, 2, 3, 4].map((i) => rect({ x: 60, y: 90 + i * 120, width: 600, height: 80, radius: 20, fill: i === 2 ? "#3a3a3a" : C.rule })), rect({ x: 60, y: 720, width: 280, height: 80, radius: 40, fill: C.white }));
    if (v === 4) kids.push(rect({ x: 60, y: 90, width: 600, height: 50, radius: 25, fill: C.rule }), rect({ x: 60, y: 200, width: 600, height: 420, radius: 30, fill: "#2a2a2a" }), rect({ x: 60, y: 680, width: 600, height: 120, radius: 30, fill: "#3a3a3a" }));
    // the tile leaves its dot: the tile sinks away and the dot flies to the middle
    const tdx = W / 2 - (x + dotAt[0]), tdy = H / 2 - (y + dotAt[1]), when = r3(BURST[0] + ((r * 5 + c * 11) % 9) * 0.012);
    tiles.push(box(x, y, TILE.w, TILE.h, kids, { origin: "center", animate: [{ property: "scale", keyframes: keys([[0, 1], [when - 0.1, 1, IN], [when + 0.05, 0.001]]) }] }));
    tiles.push(box(x + dotAt[0] - 38, y + dotAt[1] - 38, 76, 76, [disc(38, 38, 38, C.red)], { motionBlur: BLUR, origin: "center",
      animate: [{ property: "offsetX", keyframes: keys([[0, 0], [when, 0, IN], [BURST[1], tdx]]) }, { property: "offsetY", keyframes: keys([[0, 0], [when, 0, IN], [BURST[1], tdy]]) }] }));
  }
  const PULLED = 0.155;
  const world = box(CX + CW / 2 - 6000, CY + CH / 2 - 6000, 12000, 12000, [box(6000 - CX - CW / 2, 6000 - CY - CH / 2, W, H, [
    box(0, 0, W, H, tiles, { animate: [{ property: "opacity", keyframes: keys([[0, 0], [PULL[0] - 0.05, 0, OUT], [PULL[0] + 0.1, 1]]) }] }), cardBody, sliderFill, toggle,
  ])], { origin: "center", animate: [
    { property: "scale", keyframes: keys([[0, 1], [PULL[0], 1, GLIDE], [PULL[1], PULLED], [BURST[0], PULLED * 0.97]]) },
    { property: "offsetY", keyframes: keys([[0, 0], [PULL[0], 0, GLIDE], [PULL[1], H / 2 - (CY + CH / 2)]]) },
    { property: "rotation", keyframes: keys([[0, 0], [PULL[0], 0, GLIDE], [PULL[1], -4], [BURST[0], -5]]) }] });
  const wallLine = box(70, 1540, 940, 150, [rect({ x: 0, y: 0, width: 470, height: 130, radius: 24, fill: C.dark }), k.rise("All in code", { x: 34, y: 28, size: 62, weight: 700, color: C.white, at: 0 })],
    { at: PULL[0] + 0.1, duration: r3(BURST[0] - PULL[0] + 0.1), animate: [{ property: "opacity", keyframes: keys([[0, 1], [BURST[0] - PULL[0] - 0.1, 1, IN], [BURST[0] - PULL[0] + 0.1, 0]]) }] });
  const knob = { x: TG.x + TG.h / 2, y: TG.y + TG.h / 2 }, knobOn = { x: TG.x + TG.w - TG.h / 2, y: TG.y + TG.h / 2 };
  const knobCard = { x: tgOn.x + TG.w - TG.h / 2, y: tgOn.y + TG.h / 2 };
  const SLX = CX + SL.x, SLY = CY + SL.y;
  const CHX = CX + CHART.x, CHY = CY + CHART.y;
  const chartPen = chart.filter((_, i) => i % 3 === 0).map(([u, v], i, all) => ({ at: r3(COUNT[0] + (COUNT[1] - COUNT[0]) * [0.45, 0, 0.25, 1].length * 0 + (COUNT[1] - COUNT[0]) * ease(i / (all.length - 1))), x: CHX + u * CHART.w, y: CHY + v * CHART.h, move: 0.04, curve: "linear" }));
  function ease(u) { // the draw's curve (0.45, 0, 0.25, 1), its time solved for the progress u: the pen keeps pace with the line
    const bz = (t, a, c) => 3 * a * t * (1 - t) ** 2 + 3 * c * t * t * (1 - t) + t ** 3;
    let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (bz(m, 0, 1) < u) lo = m; else hi = m; }
        return bz(lo, 0.45, 0.25);
  }
  const btn = { x: W / 2 + 190, y: CY + CH - 150 + 48 };
  const s4dot = dot([
    { ...final },
    { at: 0.2, ...knob, move: 0.2 },
    { at: DARK[0], ...knobOn, move: 0.14 },
    { at: 1.0, x: knobCard.x, y: knobCard.y, move: 0.25 },
    { at: SLIDE[0], x: SLX, y: SLY, move: 0.2, hop: 90 },
    { at: SLIDE[1], x: SLX + SL.w, y: SLY, move: SLIDE[1] - SLIDE[0] },
    { at: COUNT[0], x: CHX + chart[0][0] * CHART.w, y: CHY + chart[0][1] * CHART.h, move: 0.18, hop: 60 },
    ...chartPen.slice(1),
    { at: PRESS, ...btn, move: 0.22 },
    { at: PULL[0], ...btn },
    { at: PULL[1], x: W / 2, y: H / 2 + (btn.y - (CY + CH / 2)) * PULLED, move: PULL[1] - PULL[0] },
    { at: BURST[1], x: W / 2, y: H / 2, move: 0.3 },
  ], { r: 30, squash: [DARK[0], SLIDE[0], PRESS], scale: [[0, 1.4], [0.2, 1.4, GLIDE], [0.32, 1], [PULL[0], 1, GLIDE], [PULL[1], 0.6], [BURST[1] - 0.05, 0.6, POP], [BURST[1] + 0.12, 1.3]] });
  const head4 = swapHead("type", "interfaces", 0.42, C.ink, C.white, [
    box(0, 0, 900, DS * 1.32, [k.T("I draw", { x: 0, y: 0, size: DS, weight: 700, color: "#6a6a66" })], { at: DARK[1] }),
  ]);
  const head4out = (node) => box(0, 0, W, H, [node], { animate: [{ property: "opacity", keyframes: keys([[0, 1], [PULL[0], 1, IN], [PULL[0] + 0.2, 0]]) }] });
  scene(S3, S4, C.paper, [black, head4out(head4), head4out(sub("Cards, sliders, charts", DARK[1] + 0.2, "#6a6a66")), world, wallLine, s4dot]);

  // =========================================================================================================
  // 5. b(27) → b(37): "ideas", the dot over its i hopping across it; five words of our own, the dot the idea of each.
  const S5 = b(37), D5 = r3(S5 - S4);
  const IS = 300, IX = 110, IY = 880;
  const idDot = idot(IX, IY, IS);
  const ideaPlaces = places(k, "ıdeas", IS, 700);
  const ideasW = k.width("ıdeas", IS, 700);
  const hopOn = (i) => ({ x: IX + ideaPlaces[i].x + ideaPlaces[i].w / 2, y: IY + IS * ASC - IS * XH - 30 });
  const SH5 = [r3(b(29) - S4), r3(b(29) - S4 + 0.4)];
  const ideasHead = box(IX, IY - 180, 1000, 600, [box(0, 0, 1000, 600, [
    box(0, 0, 900, 160, [k.T("I draw", { x: 0, y: -40, size: 110, weight: 700, color: "#6a6a66" })], { animate: [{ property: "offsetY", keyframes: keys([[0, 60, OUT], [0.35, 0]]) }, { property: "opacity", keyframes: keys([[0, 0, OUT], [0.2, 1]]) }] }),
    ...letters("ıdeas", { x: 0, y: 180, size: IS, at: 0.08, color: C.white }),
  ])], { animate: [{ property: "scale", keyframes: keys([[0, 1], [SH5[0], 1, GLIDE], [SH5[1], 0.3]]) },
    { property: "offsetX", keyframes: keys([[0, 0], [SH5[0], 0, GLIDE], [SH5[1], HEAD.x - IX]]) },
    { property: "offsetY", keyframes: keys([[0, 0], [SH5[0], 0, GLIDE], [SH5[1], HEAD.y - (IY - 180) + 20]]) }] });
  // the dot over the header's i once it is small: the header keeps an i without a dot, so the dot stays the only red
  const headI = { x: HEAD.x + (idDot.x - IX) * 0.3, y: HEAD.y + 20 + (180 + idDot.y - IY) * 0.3 };
  // the words
  const WS = 250, WY = 900, SLOT5 = r3(1.5 * BEAT), W0 = r3(SH5[1] + 0.05);
  const words = [
    { text: "ȷump", at: W0 }, { text: "zoom", skip: 2, at: r3(W0 + SLOT5) }, { text: "spın", at: r3(W0 + 2 * SLOT5) },
    { text: "drıp", at: r3(W0 + 3 * SLOT5) }, { text: "pıxel", at: r3(W0 + 4 * SLOT5) },
  ];
  const wordNodes = [], wordDots = [];
  words.forEach((w, i) => {
    const ww = k.width(w.text, WS, 700), x = Math.round((W - ww) / 2), pl = places(k, w.text, WS, 700), end = i < words.length - 1 ? words[i + 1].at : D5;
    wordNodes.push(box(0, 0, W, H, [...arrive(w.text, { x, y: WY, size: WS, at: i ? 0.08 : 0, skip: w.skip })], { at: w.at, duration: r3(end - w.at - 0.1) }));
    wordNodes.push(box(0, 0, W, H, thrown(w.text, { x, y: WY, size: WS, out: 0, up: true, skip: w.skip }), { at: r3(end - 0.1), duration: 0.34 }));
    const base = WY + WS * ASC;
    const letter = (n) => pl.filter((l) => l.ch !== " ")[n];
    if (i === 0) { const j = pl[0]; const c = { x: x + j.x + j.w / 2 + WS * 0.06, y: base - WS * (XH + 0.19) };
      wordDots.push({ at: w.at + 0.2, ...c, move: 0.2, hop: 140 }, { at: w.at + 0.45, x: c.x, y: c.y - 170, move: 0.22, curve: OUT }, { at: w.at + 0.66, ...c, move: 0.2, curve: IN }); }
    if (i === 1) { const o2 = pl[2], ink = face.shapeRun("o", { size: WS, axes: { wght: 700 } }).ink; const c = { x: x + o2.x + (ink.left + ink.right) / 2, y: base - WS * XH / 2 };
      wordDots.push({ at: w.at + 0.2, ...c, move: 0.2, hop: 120 }); w.zoom = [w.at + 0.2, w.at + 0.42]; }
    if (i === 2) { const ı = pl[2]; const c = { x: x + ı.x + ı.w / 2, y: base - WS * (XH + 0.19) };
      wordDots.push({ at: w.at + 0.2, ...c, move: 0.2, hop: 120 });
      const n = 28, R = WS * 0.3, a0 = w.at + 0.24, dur = 0.62, io = (u) => u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
      for (let s = 1; s <= n; s++) { const ang = io(s / n) * 4 * Math.PI; wordDots.push({ at: r3(a0 + dur * s / n), x: c.x + R * Math.sin(ang), y: c.y - R + R * Math.cos(ang), move: dur / n, curve: "linear" }); } }
    if (i === 3) { const ı = pl[2]; const c = { x: x + ı.x + ı.w / 2, y: base - WS * (XH + 0.19) };
      wordDots.push({ at: w.at + 0.2, ...c, move: 0.2, hop: 120 }, { at: w.at + 0.62, x: c.x, y: base + 70, move: 0.3, curve: IN }, { at: w.at + 0.78, ...c, move: 0.12, curve: OUT }); w.drip = w.at + 0.32; }
    if (i === 4) { const ı = pl[1]; const c = { x: x + ı.x + ı.w / 2, y: base - WS * (XH + 0.19) };
      wordDots.push({ at: w.at + 0.2, ...c, move: 0.2, hop: 120 }); w.pixel = { ...c, at: w.at + 0.3 }; }
    void letter;
  });
  // the zoom: the dot is the second o, and grows to it
  const oInk = face.shapeRun("o", { size: WS, axes: { wght: 700 } }).ink, OZ = r3((oInk.right - oInk.left) / 2 / idDot.r);
  const zoomScale = [[0, 1], [words[1].zoom[0], 1, POP], [words[1].zoom[0] + 0.18, OZ], [words[1].zoom[1], OZ, POP], [words[1].zoom[1] + 0.12, OZ * 1.25],
    [words[1].zoom[1] + 0.26, OZ], [words[2].at - 0.05, OZ, GLIDE], [words[2].at + 0.15, 1], [words[4].at + 0.29, 1, SNAP], [words[4].at + 0.3, 0.001]];
  // the drip: stretched downward before it falls
  const s5dot = dot([
    { x: W / 2, y: H / 2 },
    { at: 0.32, ...idDot, move: 0.32, hop: 80 },
    { at: 0.56, ...hopOn(2), move: 0.18, hop: 70 },
    { at: 0.8, ...hopOn(3), move: 0.18, hop: 60 },
    { at: 1.02, ...idDot, move: 0.2, hop: 80 },
    { at: SH5[1], ...headI, move: SH5[1] - SH5[0] },
    ...wordDots,
    { at: D5, ...words[4].pixel },
  ], { r: idDot.r, squash: [0.32, 0.56, 0.8, 1.02, words[0].at + 0.66], scale: [...zoomScale.slice(0, 1), [SH5[0], 1, GLIDE], [SH5[1], 0.45], [words[0].at, 0.45, GLIDE], [words[0].at + 0.2, 1], ...zoomScale.slice(1)] });
  // the spin: a second dot circles the i while the first hides under it
  const pix = words[4].pixel, square = box(pix.x - idDot.r, pix.y - idDot.r, 2 * idDot.r, 2 * idDot.r, [path({ x: 0, y: 0, width: 2 * idDot.r, height: 2 * idDot.r, d: rr(2 * idDot.r, 2 * idDot.r, idDot.r), morphTo: rr(2 * idDot.r, 2 * idDot.r, 0.01), fill: C.red,
    animate: [{ property: "morphProgress", keyframes: keys([[0, 0, SNAP], [0.15, 1]]) }] })], { at: pix.at, origin: "center", animate: [{ property: "rotation", keyframes: keys([[0, 45, SNAP], [0.2, 0]]) }] });
  scene(S4, S5, C.dark, [ideasHead, sub("Words the dot makes", SH5[1] - 0.05, "#6a6a66"), ...wordNodes, s5dot, square, ring(idDot.x, idDot.y, 0.33, C.white)]);

  // =========================================================================================================
  // 6. b(37) → b(50): two dots, one red, and "2 frames"; every dot splits in two up to 2,048; a grid of 2,183 takes
  // the sizes of a frame of the showreel; "2,183 frames. The next one is yours."
  const S6 = b(50), D6 = r3(S6 - S5);
  const LEVEL0 = 0.3, LSTEP = r3(BEAT / 2), LEVELS = 11, GRID_AT = r3(LEVEL0 + LEVELS * LSTEP), WAVE = GRID_AT + 0.15, TONE = [GRID_AT + 1.0, GRID_AT + 1.6];
  const gridOf = (L) => { const c = 2 ** Math.floor(L / 2), r = 2 ** Math.ceil(L / 2); return { c, r, at: (i) => [((i % c) + 0.5) * W / c, (Math.floor(i / c) + 0.5) * H / r] }; };
  const dotNodes = [];
  let red = { L: 0, i: 0 };
  for (let L = 1; L <= LEVELS; L++) {
    const g = gridOf(L), pg = gridOf(L - 1), at = r3(LEVEL0 + (L - 1) * LSTEP), until = L === LEVELS ? r3(GRID_AT + 0.02 - at) : r3(LSTEP + 0.02);
    const rad = Math.min(30, 0.28 * Math.min(W / g.c, H / g.r));
    const kids = [];
    for (let i = 0; i < g.c * g.r; i++) {
      const [x, y] = g.at(i), col = i % g.c, row = Math.floor(i / g.c);
      // the parent: the grid before had half the columns (L even) or half the rows (L odd)
      const pi = L % 2 === 0 ? Math.floor(col / 2) + row * pg.c : col + Math.floor(row / 2) * pg.c;
      const [px, py] = L === 1 ? [W / 2, H / 2] : pg.at(pi);
      const sib = L % 2 === 0 ? g.at((col ^ 1) + row * g.c) : g.at(col + (row ^ 1) * g.c), mid = (q) => Math.hypot(q[0] - W / 2, q[1] - H * 0.62);
      const isRed = L === 1 ? i === 1 : pi === red.i && mid([x, y]) < mid(sib);
      if (isRed) red = { L, i };
      kids.push(box(px - rad, py - rad, 2 * rad, 2 * rad, [disc(rad, rad, rad, isRed ? C.red : C.white)], { motionBlur: L < 8 ? BLUR : undefined,
        animate: [{ property: "offsetX", keyframes: keys([[0, 0, OUT], [0.2, x - px]]) }, { property: "offsetY", keyframes: keys([[0, 0, OUT], [0.2, y - py]]) }] }));
    }
    dotNodes.push(box(0, 0, W, H, kids, { at, duration: until }));
  }
  // the grid of 2,183: 37 by 59, its dots taking the brightness of the planet of the showreel's 43rd second
  const GC = 37, GR = 59, tone = fs.readFileSync("assets/planet.gray"), PX = W / GC, PY = H / GR, GRAD = 11;
  const redCell = { c: 24, r: 44 };
  const grid = [];
  for (let r = 0; r < GR; r++) for (let c = 0; c < GC; c++) {
    const x = (c + 0.5) * PX, y = (r + 0.5) * PY, v = Math.max(0, tone[r * GC + c] / 255 - 0.32) / 0.68, d = Math.hypot(x - W / 2, y - H / 2) / 1100;
    const wave = r3(WAVE + d * 0.4), tAt = r3(TONE[0] + (r / GR) * (TONE[1] - TONE[0])), size = r3(0.1 + 1.45 * Math.pow(v, 1.15));
    if (c === redCell.c && r === redCell.r) continue;
    grid.push(disc(x, y, GRAD, C.white, { origin: "center", animate: [{ property: "scale", keyframes: keys([[0, 0.001], [GRID_AT, 0.001, OUT], [GRID_AT + 0.12, 1], [wave, 1, OUT], [wave + 0.12, 1.55, GLIDE], [wave + 0.4, 1], [tAt, 1, GLIDE], [tAt + 0.35, size]]) }] }));
  }
  const gridNode = box(0, 0, W, H, grid);
  const LINE_AT = TONE[1] + 0.1, NEXT_AT = LINE_AT + 3 * BEAT / 2;
  // the count on a black plate in the middle, a number a level
  const counts = [];
  for (let L = 1; L <= LEVELS; L++) {
    const at = r3(LEVEL0 + (L - 1) * LSTEP), n = (2 ** L).toLocaleString("en-US");
    counts.push(box(0, 0, W, H, [box(W / 2 - 230, H / 2 - 110, 460, 220, [
      ...(L >= 5 ? [rect({ x: 0, y: 0, width: 460, height: 220, radius: 6, fill: C.dark })] : []),
      k.T(n, { x: 0, y: 14, w: 460, size: 130, weight: 700, color: C.white, align: "center" }),
      k.T("frames", { x: 0, y: 156, w: 460, size: 40, weight: 600, color: C.white, align: "center" })], { origin: "center", animate: [{ property: "scale", keyframes: keys([[0, 1.15, SNAP], [0.16, 1]]) }] })],
    { at, duration: L === LEVELS ? r3(GRID_AT - at) : r3(LSTEP) }));
  }
  const bigCount = box(W / 2 - 260, H / 2 - 110, 520, 220, [rect({ x: 0, y: 0, width: 520, height: 220, radius: 6, fill: C.dark }),
    k.T("2,183", { x: 0, y: 14, w: 520, size: 130, weight: 700, color: C.white, align: "center" }),
    k.T("frames", { x: 0, y: 156, w: 520, size: 40, weight: 600, color: C.white, align: "center" })],
  { at: GRID_AT, duration: r3(TONE[0] + 0.2 - GRID_AT), origin: "center", animate: [{ property: "scale", keyframes: keys([[0, 1.15, SNAP], [0.16, 1], [TONE[0] - GRID_AT, 1, IN], [TONE[0] + 0.2 - GRID_AT, 0.5]]) }, { property: "opacity", keyframes: keys([[0, 1], [TONE[0] - GRID_AT, 1, IN], [TONE[0] + 0.2 - GRID_AT, 0]]) }] });
  // the lines on the picture's dark foot
  const foot = rect({ x: 0, y: 1380, width: W, height: 540, fill: { kind: "linear", angle: 180, stops: [{ offset: 0, color: "#0d0d0d00" }, { offset: 0.45, color: "#0d0d0dee" }, { offset: 1, color: "#0d0d0d" }] }, at: TONE[1] - 0.2,
    animate: [{ property: "opacity", keyframes: keys([[0, 0, OUT], [0.3, 1]]) }] });
  const L6 = { x: 80, y: 1560, size: 92 };
  const framesW = k.width("2,183 frames", L6.size, 700);
  const lastStop = { x: L6.x + framesW + L6.size * 0.12, y: L6.y + L6.size * ASC - L6.size * STEM[700] * 0.62 };
  const lines6 = [box(L6.x, L6.y, 900, 130, [k.rise("2,183 frames", { x: 0, y: 0, size: L6.size, weight: 700, color: C.white, at: 0 })], { at: r3(LINE_AT) }),
    box(L6.x, L6.y + 130, 960, 100, [k.rise("The next one is yours", { x: 0, y: 0, size: 62, weight: 600, color: C.white, at: 0 })], { at: r3(NEXT_AT) })];
  const redAt = gridOf(LEVELS).at(red.i), cell = [(redCell.c + 0.5) * PX, (redCell.r + 0.5) * PY];
  const s6dot = dot([
    { ...words[4].pixel },
    { at: LEVEL0, x: W / 2, y: H / 2, move: LEVEL0 },
    ...Array.from({ length: LEVELS }, () => null).flatMap(() => []),
    { at: GRID_AT, x: redAt[0], y: redAt[1], move: 0.01 },
    { at: GRID_AT + 0.2, x: cell[0], y: cell[1], move: 0.2 },
    { at: LINE_AT + 0.25, ...lastStop, move: 0.3, hop: 120 },
    { at: D6, ...lastStop },
  ], { r: idDot.r, at: 0, until: LEVEL0 + 0.02, squash: [] });
  const s6dotB = dot([{ x: cell[0], y: cell[1] }, { at: LINE_AT + 0.25 - GRID_AT, ...lastStop, move: 0.3, hop: 120 }, { at: D6 - GRID_AT, ...lastStop }],
    { r: GRAD, at: GRID_AT, squash: [LINE_AT + 0.25 - GRID_AT], scale: [[0, 1], [LINE_AT - GRID_AT, 1, POP], [LINE_AT + 0.3 - GRID_AT, lastStop && 1.4]] });
  scene(S5, S6, C.dark, [...dotNodes, gridNode, foot, ...counts, bigCount, ...lines6, s6dot, s6dotB], 1.04);

  // =========================================================================================================
  // 7. b(50) → T: the name, its line and its address, the dot its full stop; everything falls into the dot and the
  // camera pulls out of the hourglass's waist to the first frame.
  const D7 = r3(T - S6);
  const NAME = { x: 80, y: 1420, size: 180 }, nameW = k.width("ketara", NAME.size, 700);
  const nameStop = { x: NAME.x + nameW + NAME.size * 0.13, y: NAME.y + NAME.size * ASC - NAME.size * STEM[700] * 0.62 };
  const COLLAPSE = [r3(D7 - 1.25), r3(D7 - 0.85)], OUTRO = [COLLAPSE[1], D7];
  const grid7 = [];
  for (let r = 0; r < GR; r++) for (let c = 0; c < GC; c++) {
    const x = (c + 0.5) * PX, y = (r + 0.5) * PY, v = Math.max(0, tone[r * GC + c] / 255 - 0.32) / 0.68, size = r3(0.1 + 1.45 * Math.pow(v, 1.15)), d = Math.hypot(x - nameStop.x, y - nameStop.y) / 2000;
    if (c === redCell.c && r === redCell.r) continue;
    const go = r3(COLLAPSE[0] + d * 0.25);
    grid7.push(disc(x, y, GRAD, C.white, { origin: "center", animate: [{ property: "scale", keyframes: keys([[0, size], [go, size, IN], [go + 0.2, 0.001]]) }] }));
  }
  const out7 = r3(COLLAPSE[0] - 0.1);
  const end = [
    rect({ x: 0, y: 1380, width: W, height: 540, fill: { kind: "linear", angle: 180, stops: [{ offset: 0, color: "#0d0d0d00" }, { offset: 0.45, color: "#0d0d0dee" }, { offset: 1, color: "#0d0d0d" }] } }),
    ...letters("2,183 frames", { x: L6.x, y: L6.y, size: L6.size, color: C.white, out: 0.0, outStagger: 0.012 }),
    ...letters("The next one is yours", { x: L6.x, y: L6.y + 130, size: 62, weight: 600, color: C.white, out: 0.05, outStagger: 0.01 }),
    ...letters("ketara", { x: NAME.x, y: NAME.y, size: NAME.size, color: C.white, at: 0.25, out: out7 }),
    ...letters("Motion graphics in code · Skia · MIT", { x: NAME.x + 6, y: NAME.y + 230, size: 40, weight: 500, color: "#9a9a96", at: 0.55, stagger: 0.008, out: out7 + 0.05, outStagger: 0.006 }),
    ...letters("github.com/breslavsky/ketara", { x: NAME.x + 6, y: NAME.y + 300, size: 40, weight: 600, color: C.white, at: 0.75, stagger: 0.008, out: out7 + 0.08, outStagger: 0.006 }),
  ];
  // the outro: a paper disc opens from the dot, and the hourglass comes back at the scale the dive left it
  const back = box(W / 2 - 2400, H / 2 - 2400, 4800, 4800, [disc(2400, 2400, 2400, C.paper)], { at: OUTRO[0], origin: "center",
    animate: [{ property: "scale", keyframes: keys([[0, 0.004, IN], [0.3, 1]]) }] });
  const returning = box(WAIST.x - 3000, WAIST.y - 3000, 6000, 6000, [box(3000 - WAIST.x, 3000 - WAIST.y, W, H, numberNodes([box(WAIST.x, WAIST.y, 1, 1, hourglass({ sand: [[0, 0, 0.5]] }))]))],
    { at: OUTRO[0] + 0.05, origin: "center", animate: [
      { property: "scale", keyframes: keys([[0, 26, OUT], [OUTRO[1] - OUTRO[0] - 0.05, 1]]) },
      { property: "offsetX", keyframes: keys([[0, W / 2 - WAIST.x], [0.15, W / 2 - WAIST.x, GLIDE], [OUTRO[1] - OUTRO[0] - 0.05, 0]]) },
      { property: "offsetY", keyframes: keys([[0, H / 2 - WAIST.y], [0.15, H / 2 - WAIST.y, GLIDE], [OUTRO[1] - OUTRO[0] - 0.05, 0]]) },
      { property: "blur", keyframes: keys([[0, 14, OUT], [0.4, 0]]) }] });
  const s7dot = dot([
    { ...lastStop },
    { at: 0.5, ...nameStop, move: 0.3, hop: 260 },
    { at: COLLAPSE[1], x: W / 2, y: H / 2, move: 0.4 },
    { at: OUTRO[0] + 0.3, x: W / 2, y: H / 2 },
  ], { r: GRAD * 1.4, squash: [0.5], until: OUTRO[0] + 0.32, scale: [[0, 1], [0.3, 1, GLIDE], [0.5, NAME.size * STEM[700] * 0.62 / (GRAD * 1.4)], [COLLAPSE[0], NAME.size * STEM[700] * 0.62 / (GRAD * 1.4), GLIDE], [COLLAPSE[1], 1.6], [OUTRO[0] + 0.3, 0.3]] });
  scene(S6, T, C.dark, [box(0, 0, W, H, grid7), ...end, ring(nameStop.x, nameStop.y, 0.51, C.white), back, returning, s7dot], 1.02);

  for (const s of composed.filter((_, i) => process.env.ONLY == null || +process.env.ONLY === i)) p.compose(s.node, { at: s.from, dur: r3(s.to - s.from), name: `s${s.from}` });
  p.compose(k.grade({ grain: { amount: 0.05 } }), { at: 0, dur: T, name: "grade" });
  const music = await p.add("assets/audio/minimal-tech-promo-32s.m4a");
  p.cut(music, { at: 0, dur: T });
};
