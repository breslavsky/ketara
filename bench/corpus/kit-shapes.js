// bench {"times": [0.2, 0.5, 0.8, 1.1, 1.4, 1.7, 2.0, 2.3, 2.6, 2.9, 3.3, 3.9]}
// A shape that turns into the next and a cloud of dots that goes from form to form.
import { kit } from "./lib/kit.js";
export default async (ctx) => {
  const W = 1280, H = 720, { rect, frame } = ctx;
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: "#101020" });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const k = kit(ctx, { font, weight: 700, ink: "#ffffff", accent: "#e9177d", frame: { w: W, h: H } });
  p.compose(k.scene([
    k.shapes(["circle", "square", "triangle", "flower", "star"], { x: 360, y: 360, at: 0.2, every: 0.6,
      colors: ["#e83e32", "#3a3cf2", "#f2ca41", "#e83e32", "#ffffff"], box: true, labels: true, until: 3.6 }),
    k.points(["grid", "wave", "sphere", "torus", "cube"], { x: 900, y: 360, w: 520, h: 360, size: 300, n: 300, at: 0.1,
      every: 0.6, turn: 0.4, color: "#ffffff", accent: "#e83e32", until: 3.9 }),
  ], { w: W, h: H, bg: "#101020", dur: 4 }), { at: 0, dur: 4, name: "kit-shapes" });
};
