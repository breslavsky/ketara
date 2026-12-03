// bench {"times": [0.1, 0.5, 1.0, 1.6, 2.2, 2.6, 2.95]}
// Films drawn from numbers: a number that counts up with its thousands parted, one with a decimal and a unit, a
// line that draws itself, a thing moved by a function of time, and a scene that opens through an iris.
import { kit } from "./lib/kit.js";
import { fx } from "./lib/fx.js";
export default async (ctx) => {
  const W = 1280, H = 720, { rect, frame, path } = ctx;
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: "#0b0f2e" });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const k = kit(ctx, { font, weight: 800, ink: "#eef1ff", accent: "#5874ff", frame: { w: W, h: H } });
  const x = fx(ctx, { w: W, h: H, accent: "#5874ff" });
  p.compose(k.scene([
    k.T("DISTANCE", { x: 60, y: 50, role: "label", color: "#c8ff4d" }),
    k.count(4003, { x: 60, y: 90, size: 190, color: "#5874ff", at: 0.1, dur: 1.4 }),
    k.count(41.7, { x: 60, y: 330, size: 60, suffix: " km a ride", at: 0.3, dur: 1.0 }),
    k.draw("M0 200 C120 40 200 220 320 120 C420 40 520 200 700 20", { x: 60, y: 440, w: 700, h: 240, width: 12, at: 0.2, dur: 1.4 }),
    frame({ x: 900, y: 120, width: 240, height: 240, layout: "none", origin: "center", animate: [{ property: "rotation", value: (t) => t * 90, duration: 2 }] }, [
      rect({ x: 0, y: 0, width: 240, height: 240, radius: 40, fill: "#5874ff" }), rect({ x: 100, y: 20, width: 40, height: 80, radius: 20, fill: "#eef1ff" })]),
    rect({ x: 980, y: 500, width: 80, height: 80, radius: 40, fill: "#ff6bb5", animate: [{ property: "offsetY", value: (t) => Math.sin(t * 6) * 60, duration: 2 }] }),
    path({ x: 800, y: 420, width: 100, height: 100, d: "M0 0 L100 0 L100 100 L0 100 Z", stroke: { width: 6, color: "#c8ff4d" }, fill: "#c8ff4d", draw: 0,
      animate: [{ property: "drawProgress", from: 0, to: 1, at: 0.4, duration: 1.2 }] }),
  ], { w: W, h: H, bg: "#0b0f2e", dur: 2.45 }), { at: 0, dur: 2.45, name: "numbers" });
  p.compose(x.iris([k.scene([k.T("Ride on.", { x: 60, y: 260, size: 170, color: "#0b0f2e" })], { w: W, h: H, bg: "#c8ff4d", dur: 1 })], { x: 940, y: 240 }), { at: 2, dur: 1, name: "next" });
};
