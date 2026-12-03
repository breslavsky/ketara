// bench {"fonts": ["Rubik"], "times": [0.3, 0.8, 2.5]}
// Other languages through the kit: Russian with its digits and marks, a Latin name inside a Russian line, German, French and Spanish letters, Arabic set from the right with a Latin name inside.
import { kit } from "./lib/kit.js";
export default async (ctx) => {
  const W = 1280, H = 720, { rect, frame } = ctx;
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: "#101020" });
  const font = await p.add("assets/fonts/rubik/rubik-all-normal.woff2");
  const k = kit(ctx, { font, weight: 700, ink: "#ffffff", accent: "#e9177d", frame: { w: W, h: H } });
  p.compose(k.scene([
    k.T("Таблицы. 98%", { x: 60, y: 20, size: 64 }),
    k.rise("OKKwork быстро: 98%, за 2 дня.", { x: 60, y: 110, size: 52, at: 0.2, dur: 1.2 }),
    k.type("Привет, как дела? Отчёт за 2024 год готов, проверьте.", { x: 60, y: 190, w: 700, size: 40, lines: 2, at: 0.1, dur: 1.0 }),
    k.T("Größe, Straße, Übung · Ça coûte déjà · ¿Qué año?", { x: 60, y: 320, w: 1160, size: 40 }),
    k.T("تطبيق OKKwork سريع 2024.", { x: 60, y: 400, w: 1160, size: 72, align: "right" }),
    k.rise("مرحبا بالعالم", { x: 60, y: 520, w: 1160, size: 72, align: "right", at: 0.3 }),
    k.pill("Создать отчёт ОКК", { x: 60, y: 600, size: 40, at: 0.1 }),
  ], { w: W, h: H, bg: "#101020", dur: 3 }), { at: 0, dur: 3, name: "languages" });
};
