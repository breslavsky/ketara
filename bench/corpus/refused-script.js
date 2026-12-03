// bench {"refused": true}
// A text the font cannot draw (Thai in a font with no Thai) is refused when the film is built.
import { kit } from "./lib/kit.js";
export default async (ctx) => {
  const W = 1280, H = 720, { rect, frame } = ctx;
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: "#101020" });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const k = kit(ctx, { font, weight: 700, ink: "#ffffff", accent: "#e9177d", frame: { w: W, h: H } });
  p.compose(k.scene([
    k.T("สวัสดีชาวโลก", { x: 60, y: 300, size: 90 }),
  ], { w: W, h: H, bg: "#101020", dur: 1 }), { at: 0, dur: 1, name: "refused-script" });
};
