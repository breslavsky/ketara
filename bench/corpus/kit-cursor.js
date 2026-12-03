// bench {"times": [0, 0.6, 1.0, 1.2, 1.8, 2.2, 2.6, 2.95]}
// The pointer by places: it travels, clicks a box and types into a field.
import { kit } from "./lib/kit.js";
export default async (ctx) => {
  const W = 1280, H = 720, { rect, frame } = ctx;
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: "#f4f4f8" });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const k = kit(ctx, { font, weight: 700, ink: "#101020", accent: "#e9177d", frame: { w: W, h: H } });
  p.compose(k.scene([
    k.pop([k.T("Analyze", { x: 40, y: 22, w: 200, size: 40, color: "#ffffff" })], { x: 820, y: 520, w: 280, h: 100, radius: 50, bg: "#e9177d", at: 0 }),
    k.pop([], { x: 160, y: 300, w: 900, h: 100, radius: 50, bg: "#ffffff", at: 0 }),
    k.cursor([
      { at: 1.0, click: { x: 820, y: 520, w: 280, h: 100 } },
      { at: 1.8, type: { x: 160, y: 300, w: 900, h: 100 }, text: "skinpal.app" },
    ], { w: W, h: H, text: { color: "#101020" } }),
  ], { w: W, h: H, bg: "#f4f4f8", dur: 3 }), { at: 0, dur: 3, name: "kit-cursor" });
};
