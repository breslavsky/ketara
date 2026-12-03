// bench {"times": [0, 0.3, 0.5, 0.7, 0.9, 1.1, 1.3, 1.5, 1.9]}
// An interface laid out by the engine: a card with a row, a slider and a button, a status, and a pointer that drags the slider and clicks the button where the layout put them.
import { kit } from "./lib/kit.js";
export default async (ctx) => {
  const W = 1280, H = 720, { rect, frame } = ctx;
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: "#f4f4f8" });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const k = kit(ctx, { font, weight: 700, ink: "#101020", accent: "#e9177d", frame: { w: W, h: H } });
  p.compose(k.scene([
    ...(() => {
      const sl = k.slider({ w: 456, from: 0.3, to: 0.8, at: 0.4, dur: 0.4, labels: ["720", "1080", "1440"], badge: "Best" });
      const go = k.pill("Export video", { press: 1.2, icon: "download" });
      const card = k.card([k.T("Export", { role: "ui-title", hug: true }), k.item("Format", "Reels · 9:16"), sl, go], { x: 100, y: 80, w: 520, at: 0.2 });
      return [card, k.status("Exported · 1080 × 1080", { x: 700, y: 120, icon: "circle-check" }), k.cursor([{ drag: sl }, { click: go }], { w: W, h: H })];
    })(),
  ], { w: W, h: H, bg: "#f4f4f8", dur: 2 }), { at: 0, dur: 2, name: "kit-ui" });
};
