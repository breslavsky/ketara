// bench {"times": [0.3, 0.6, 1.0, 1.15, 1.5, 1.9, 2.5, 3.0, 3.3, 3.5, 3.9, 4.5, 5.0, 5.2, 5.45]}
// The template's moves (source/lib/fx.js): a whip, a bar, an echo, a dance, a glitch, a dive with speed lines, a
// frame collapsing into a line that opens, chrome type cut in two, a side camera and a picture breaking into shards.
import { kit } from "./lib/kit.js";
import { fx } from "./lib/fx.js";
export default async (ctx) => {
  const { frame, rect } = ctx, W = 540, H = 960;
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: "#0d0b1e" });
  const k = kit(ctx, { font: await p.add("assets/fonts/manrope/manrope-all-normal.woff2"), weight: 800, ink: "#ffffff" });
  const x = fx(ctx, { w: W, h: H });
  const word = (s, y, size, color) => k.T(s, { x: 0, y, w: W, size, align: "center", color });
  const hits = [{ t: 0.4, s: 1 }, { t: 0.8, s: 0.6 }];
  p.compose(frame({ width: W, height: H, layout: "none", clip: true, background: "#faf9ff" }, [
    x.dance(x.echo((c) => word("ECHO", 0, 100, c), { y: 400, gap: 120, dur: 1.2 }), hits, { dur: 1.2 }),
    x.whip(word("WHIP", 150, 110, "#0d0b1e"), { at: 0.4, from: 300, stretch: 1.6 }), x.bar({ at: 1.0, dur: 0.19 }),
  ]), { at: 0, dur: 1.2 });
  p.compose(frame({ width: W, height: H, layout: "none", clip: true }, [
    x.dive([x.glitch([word("GLITCH", 350, 110, "#e9177d")], { bursts: [[0, 0.13, 1]] }), rect({ x: 450, y: 450, width: 30, height: 30, fill: "#e9177d" })], { x: 465, y: 465, at: 0.5, dur: 0.48 }),
    x.streaks({ x: 465, y: 465, at: 0.5, dur: 0.48 }),
  ]), { at: 1.2, dur: 1 });
  p.compose(frame({ width: W, height: H, layout: "none", clip: true }, [
    x.dust(), x.chrome([word("UNDER", 410, 130)], { top: 440, bottom: 540, at: 1.0 }),
    x.chrome([word("CUT", 390, 190)], { top: 430, bottom: 575, sweeps: [0.5], cut: 1.0 }),
    x.brackets({ x: 75, y: 410, w: 390, h: 190, at: 0.7 }), x.line({ at: 1.0 }), ...x.open({ at: 0.3, dur: 0.4 }), x.toLine({ dur: 0.24 }),
  ]), { at: 2.2, dur: 1.8 });
  p.compose(x.shatter([x.tilt([word("TILT", 350, 150)], { yaw: x.stepped(hits, 1.5, 0.7, -0.4), pitch: [0.25, 0.1], dist: [1.9, 1.5] }, { dur: 1.5 })], { at: 0.9, dur: 0.58 }), { at: 4.0, dur: 1.5 });
};
