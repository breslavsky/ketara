// bench {"times": [0, 0.5, 1.0, 1.2, 1.5, 2.0, 2.9]}
// The end of a film: the last card goes, the logo and the site come.
import { kit } from "./lib/kit.js";
export default async (ctx) => {
  const W = 1280, H = 720, { rect, frame } = ctx;
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: "#f4f4f8" });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const k = kit(ctx, { font, weight: 700, ink: "#101020", accent: "#e9177d", frame: { w: W, h: H } });
  p.compose(k.scene([
    ...(await (async () => {
      const logo = await p.add("assets/bench/mark.svg");
      const last = k.card([k.T("Exported", { role: "ui-title" })], { x: 440, y: 280 });
      return [last, k.outro(logo, { url: "example.com", line: "your film in motion", at: 1.0, from: last })];
    })()),
  ], { w: W, h: H, bg: "#f4f4f8", dur: 3 }), { at: 0, dur: 3, name: "kit-outro" });
};
