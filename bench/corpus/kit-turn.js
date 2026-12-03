// bench {"times": [0, 0.9, 1.0, 1.1, 1.25, 1.4, 1.5, 1.9]}
// One box turning into another: by sizes written out, and between two cards measured by the engine.
import { kit } from "./lib/kit.js";
export default async (ctx) => {
  const W = 1280, H = 720, { rect, frame } = ctx;
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: "#f4f4f8" });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const k = kit(ctx, { font, weight: 700, ink: "#101020", accent: "#e9177d", frame: { w: W, h: H } });
  p.compose(k.scene([
    k.turn({ x: 60, y: 60, w: 500, h: 90, radius: 45, bg: "#17142d" }, { x: 60, y: 60, w: 560, h: 160, radius: 28, bg: "#ffffff" },
      { at: 1.0, dur: 0.5, before: [k.T("Reading your brief", { x: 60, y: 22, w: 400, size: 36, color: "#ffffff" })],
        after: [k.T("Ideas in motion", { x: 40, y: 40, w: 480, size: 56, color: "#101020" })] }),
    k.turn(
      k.card([k.T("Reading your brief", { role: "ui-body", color: "#ffffff", hug: true })], { x: 680, y: 320, bg: "#17142d", radius: 45 }),
      k.card([k.T("Launch reel", { role: "ui-title", hug: true }), k.item("Format", "1080 x 1080"), k.item("Length", "16 s")], { x: 640, y: 260, w: 560, bg: "#ffffff" }),
      { at: 1.0, dur: 0.5 }),
  ], { w: W, h: H, bg: "#f4f4f8", dur: 2 }), { at: 0, dur: 2, name: "kit-turn" });
};
