// bench {"times": [0, 0.2, 0.4, 0.6, 0.9, 1.2, 1.6, 2.0, 2.9]}
// The kit's ways for things to arrive: lines that stand, rise and are typed, an underline, boxes that pop, slide and wipe in, a pill, a tick, a picture.
import { kit } from "./lib/kit.js";
export default async (ctx) => {
  const W = 1280, H = 720, { rect, frame } = ctx;
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: "#faf9ff" });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const k = kit(ctx, { font, weight: 700, ink: "#1c0b5d", accent: "#e9177d", frame: { w: W, h: H } });
  p.compose(k.scene([
    k.T("A line that stands", { x: 60, y: 30, size: 64 }),
    k.rise("A line that rises", { x: 60, y: 120, size: 64, at: 0.1 }),
    k.rise("Two lines rise,\none after the other", { x: 60, y: 210, size: 48, at: 0.3, color: "#e9177d" }),
    k.type("Typed letter by letter, on two lines when it is long", { x: 60, y: 340, w: 560, size: 40, lines: 2, at: 0.2, dur: 1.2 }),
    k.underline({ x: 60, y: 450, w: 420, at: 0.6 }),
    k.T("fitted", { x: 60, y: 480, size: k.fit("fitted", 300) }),
    k.pop([k.T("pop", { x: 30, y: 30, size: 56, color: "#ffffff" })], { x: 700, y: 30, w: 240, h: 130, bg: "#1c0b5d", at: 0.2 }),
    k.slide([k.T("slide", { x: 30, y: 30, size: 56, color: "#ffffff" })], { x: 980, y: 30, w: 240, h: 130, bg: "#e9177d", radius: 28, from: "right", at: 0.4 }),
    k.wipe([k.T("wipe", { x: 30, y: 30, size: 56, color: "#ffffff" })], { x: 700, y: 200, w: 240, h: 130, bg: "#3a3cf2", radius: 28, from: "left", at: 0.6 }),
    k.pill("A pill", { x: 980, y: 220, size: 40, at: 0.8 }),
    k.check({ x: 700, y: 380, size: 72, at: 1.0 }),
    k.picture(await p.add("assets/bench/picture.png"), { x: 820, y: 380, w: 400, h: 250, from: "pop", at: 1.2 }),
  ], { w: W, h: H, bg: "#faf9ff", dur: 3 }), { at: 0, dur: 3, name: "kit-type" });
};
