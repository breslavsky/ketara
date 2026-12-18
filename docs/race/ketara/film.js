// The race scene, Ketara's side: the same scene as ../hyperframes/index.html, from ../scene.json.
import fs from "node:fs";
import { kit } from "./lib/kit.js";
const S = JSON.parse(fs.readFileSync("../scene.json", "utf8"));
const OUT = [0.16, 1, 0.3, 1], INOUT = [0.645, 0.045, 0.355, 1];
export default async (ctx) => {
  const { rect, frame } = ctx, { w: W, h: H, dur: D, grid: G } = S;
  const p = await ctx.project({ size: `${W}x${H}`, fps: S.fps, background: "#0c0c0a" });
  const sans = await p.add("assets/fonts/geist/geist-all-normal.woff2");
  const mono = await p.add("assets/fonts/geist-mono/geist-mono-all-normal.woff2");
  const k = kit(ctx, { font: sans, weight: 700, ink: "#f4f1ea", frame: { w: W, h: H } });
  const m = kit(ctx, { font: mono, weight: 500, ink: "#d4ff3a", frame: { w: W, h: H } });
  const tiles = [];
  for (let r = 0; r < G.rows; r++) for (let c = 0; c < G.cols; c++) {
    const i = r * G.cols + c, t0 = 0.2 + i * 0.02;
    tiles.push(rect({ x: G.x + c * (G.size + G.gap), y: G.y + r * (G.size + G.gap), width: G.size, height: G.size, radius: 14, fill: S.colors[i % 4], origin: "center",
      animate: [
        { property: "scale", keyframes: [{ at: 0, value: 0 }, { at: t0, value: 0, easing: OUT }, { at: t0 + 0.6, value: 1 }] },
        { property: "rotation", keyframes: [{ at: 0, value: 0 }, { at: t0, value: 0, easing: INOUT }, { at: t0 + 2, value: 180 }] },
        { property: "offsetX", keyframes: [{ at: 0, value: 0 }, { at: 4 + r * 0.08, value: 0, easing: INOUT }, { at: 5.6 + r * 0.08, value: 260 + c * 20, easing: INOUT }, { at: 7.4 + r * 0.08, value: 0 }] },
      ] }));
  }
  const bars = S.bars.map((v, i) => rect({ x: 1040 + i * 64, y: 980, width: 44, height: 300, radius: 8, fill: S.colors[i % 3],   // drawn up from its foot
    animate: [{ property: "scaleY", keyframes: [{ at: 0, value: 0 }, { at: 2 + i * 0.05, value: 0, easing: OUT }, { at: 2.8 + i * 0.05, value: -v }] }] }));
  const all = frame({ x: 0, y: 0, width: W, height: H, layout: "none",
    animate: [{ property: "opacity", keyframes: [{ at: 0, value: 1 }, { at: D - 0.8, value: 1, easing: INOUT }, { at: D, value: 0 }] }] }, [
    ...tiles, ...bars,
    k.rise(S.title[0], { x: 1040, y: 150, size: 110, at: 0.5, dur: 0.7 }),
    k.rise(S.title[1], { x: 1040, y: 280, size: 110, at: 0.7, dur: 0.7 }),
    m.count(S.count, { x: 1040, y: 440, size: 120, from: 0, at: 1, dur: 5 }),
  ]);
  p.compose(all, { at: 0, dur: D, name: "race" });
};
