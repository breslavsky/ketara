// bench {"fonts": ["Anton"], "times": [0.2, 0.9, 1.3, 2.1, 2.9]}
// What the kit took from the engine's new abilities: a display font with Latin only whose Russian letters come from
// a font to fall back on (measured, fitted and risen as one text), line icons that draw themselves into one another,
// a picture in a ready look, and a grade over the whole film.
import { kit } from "./lib/kit.js";
export default async (ctx) => {
  const W = 1280, H = 720;
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: "#101020" });
  const anton = await p.add("assets/fonts/anton/anton-all-normal-400.woff2"), manrope = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const picture = await p.add("assets/bench/picture.png");
  const k = kit(ctx, { font: anton, fallback: [manrope], ink: "#ffffff", accent: "#e9177d", frame: { w: W, h: H } });
  const line = "LAUNCH DAY: запуск";
  p.compose(k.scene([
    k.rise(line, { x: 60, y: 50, size: k.fit(line, 700, 120), at: 0.1, dur: 0.8 }),
    k.T("Готово за 2 дня, 98% done", { x: 60, y: 200, w: 520, size: 44, lines: 2 }),
    k.pill("Смотреть demo", { x: 60, y: 340, size: 34, at: 0.3 }),
    k.icons(["search", "check", "heart", "play"], { x: 330, y: 560, size: 150, at: 0.2, every: 0.8, plate: "#ffffff" }),
    k.icons(["bell", "sparkles"], { x: 110, y: 560, size: 110, times: [0.4, 1.6], color: "#f2ca41", until: 2.8 }),
    k.picture(picture, { x: 800, y: 60, w: 420, h: 280, look: { halftone: { cell: 7, color: "#ffffff" } } }),
    k.picture(picture, { x: 800, y: 380, w: 420, h: 280, look: ["aberration", "crt"], from: "pop", at: 0.5 }),
  ], { w: W, h: H, bg: "#101020", dur: 3 }), { at: 0, dur: 3, name: "looks" });
  p.compose(k.grade([{ grain: { amount: 0.12 } }, "vignette"]), { at: 0, dur: 3, name: "grade" });
};
