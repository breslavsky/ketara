// bench {"times": [0.2, 0.5, 0.9, 1.1, 1.5, 2.0, 2.2, 2.6, 2.9, 3.2, 3.6, 3.8, 4.2, 4.4]}
// One box through its states: a card, a status, a card with a button the pointer clicks, a status.
import { kit } from "./lib/kit.js";
export default async (ctx) => {
  const W = 1280, H = 720, { rect, frame } = ctx;
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: "#f4f4f8" });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const k = kit(ctx, { font, weight: 700, ink: "#101020", accent: "#e9177d", frame: { w: W, h: H } });
  p.compose(k.scene([
    ...(() => {
      const build = k.pill("Build film", { press: 0.9 });
      const box = k.morph([
        { at: 0.2, card: k.card([k.T("Bold vertical intro, 9:16", { role: "ui-body", hug: true })], { w: 640, radius: 40 }) },
        { at: 1.0, card: k.status("Reading your brief") },
        { at: 2.0, card: k.card([k.T("Your shot plan", { role: "ui-title", hug: true }), k.item("Kinetic type", "Onest"), build], { w: 600 }) },
        { at: 3.6, card: k.status("Your film is ready"), turn: 0.3 },
      ], { shadow: "rgba(16, 16, 32, 0.15)" });
      return [box, k.cursor([{ click: build }], { w: W, h: H, from: [1100, 650] })];
    })(),
  ], { w: W, h: H, bg: "#f4f4f8", dur: 4.5 }), { at: 0, dur: 4.5, name: "kit-morph" });
};
