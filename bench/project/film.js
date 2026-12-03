// The film. One script: it declares scenes on a timeline; the harness compiles, draws and renders it.
// This starter is a 9-second example of the kit (lib/kit.js), the moves (lib/fx.js) and the sound
// (music.py: a track of the music library with the kit's sounds over it): replace it with the user's film. One accent colour leads it from scene to scene.
import { kit, beats } from "./lib/kit.js";
import { fx } from "./lib/fx.js";

export default async (ctx) => {
  const { rect } = ctx;
  const W = 1920, H = 1080, PAD = 140;
  const C = { page: "#faf9ff", ink: "#1c0b5d", accent: "#e9177d", night: "#0d0b1e" };
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: C.page });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");   // `harness fonts add <family>` brings another
  const k = kit(ctx, { font, weight: 700, ink: C.ink, accent: C.accent, frame: { w: W, h: H } });
  const x = fx(ctx, { w: W, h: H, accent: C.accent, night: C.night });
  const b = beats(122);            // the tempo of the film's track (a library track at 122 BPM, from its first beat)

  // 1. the promise: the first line stands from frame 0, the second whips in on a beat,
  //    and a bar of the accent sweeps over the frame: it is the next scene's ground
  const D1 = b(8);
  p.compose(k.scene([
    k.T("Your idea,", { x: PAD, y: 360, size: 170 }),
    x.whip(k.T("in motion.", { x: PAD, y: 550, size: 170, color: C.accent }), { at: b(2) - 0.12, from: W * 0.5, stretch: 1.5 }),
    k.underline({ x: PAD, y: 756, w: 900, at: b(4), h: 14 }),
    x.bar({ at: D1 - 0.17, dur: 0.16 }),
  ], { w: W, h: H, bg: C.page, dur: D1 }), { at: 0, dur: D1, name: "promise" });

  // 2. how: on the accent, three steps tick off on the beats; then the camera dives into the
  //    full stop until its colour fills the frame, and that colour is the last scene's ground
  const D2 = b(6), STEPS = ["Describe it", "Watch it build", "Refine in words"];
  const title = "Three steps", dot = { x: PAD + k.width(title, 110) + 18, y: 206, r: 13 };
  p.compose(k.scene([x.dive([
    k.rise(title, { x: PAD, y: 110, size: 110, color: "#ffffff" }),
    rect({ x: dot.x - dot.r, y: dot.y - dot.r, width: dot.r * 2, height: dot.r * 2, radius: dot.r, fill: C.page }),
    ...STEPS.flatMap((s, i) => [
      k.check({ x: PAD, y: 330 + i * 150 + 14, size: 72, at: b(1 + i) - 0.06, bg: "#ffffff", color: C.accent }),
      k.rise(s, { x: PAD + 110, y: 330 + i * 150, size: 96, color: "#ffffff", at: b(1 + i) - 0.06, dur: 0.4 }),
    ]),
    k.pop([k.T("Bigger.", { x: 0, y: 70, w: 560, size: 120, color: "#ffffff", align: "center" })],
      { x: 1180, y: 330, w: 560, h: 300, radius: 48, bg: C.night, at: b(4) - 0.06, lift: 40 }),
  ], { x: dot.x, y: dot.y, at: D2 - 0.36, dur: 0.34, to: 120 })], { w: W, h: H, bg: C.accent, dur: D2 }), { at: D1, dur: D2, name: "steps" });

  // 3. the end card: the name lands, the button pops and is picked out, the address is underlined
  const D3 = b(4);
  p.compose(k.scene([
    k.rise("Pure Motion", { x: PAD, y: 330, size: 200 }),
    k.pill("Try it", { x: PAD, y: 640, size: 76, at: 0.5 }),
    x.brackets({ x: PAD - 20, y: 620, w: k.width("Try it", 76, 600) + 76 * 1.5 + 40, h: 76 * 1.9 + 40, at: 1.0 }),
    k.rise("example.com", { x: PAD + 420, y: 660, size: 92, at: 0.75, dur: 0.4 }),
    k.underline({ x: PAD + 420, y: 660 + 116, w: 560, at: 1.0 }),
  ], { w: W, h: H, bg: C.page, dur: D3 }), { at: D1 + D2, dur: D3, name: "end" });

  // the sound under the whole film: music.py mixes it (`harness audio source/music.py`)
  const music = await p.add("assets/audio/mix.m4a");
  p.cut(music, { at: 0, dur: D1 + D2 + D3 });
};
