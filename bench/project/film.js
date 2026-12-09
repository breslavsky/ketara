// The film. One script and one scene: the harness compiles, draws and renders it.
// This starter is a 9-second example of the kit (lib/kit.js) and the sound (sound.json: a track of the
// music library with the kit's sounds over it): replace all of it with the user's film. One thing stands
// for the whole film, a window; everything the film says happens on it, and one camera looks at it.
import { kit, beats } from "./lib/kit.js";

export default async (ctx) => {
  const { frame, rect } = ctx;
  const W = 1920, H = 1080;
  const C = { ground: "#f4f1fb", far: "#e9e3f8", blush: "#fbe3ef", ink: "#1c0b5d", accent: "#e9177d", paper: "#ffffff", field: "#f4f1fb", muted: "#7a7199" };
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: C.ground });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");   // add_fonts brings another family
  const k = kit(ctx, { font, weight: 700, ink: C.ink, accent: C.accent, muted: C.muted, frame: { w: W, h: H } });
  const b = beats(122);            // the tempo of the film's track (a library track at 122 BPM, from its first beat)
  const T = b(18), P2 = b(6), P3 = b(12);   // the film's length and where its second and third parts begin

  // One camera for the whole film: a slow drift from the first frame to the last, and three decided
  // moves on the beats: in on the field while the words are typed, out to the window filling the
  // frame while the film builds, out to the whole for the end. `y` lifts the picture, in pixels.
  const SHOTS = [
    { at: 0, s: 1, y: 0 }, { at: b(2), s: 1.03, y: 0, easing: "linear" },
    { at: b(3.2), s: 1.6, y: 224, easing: "ease-in-out" }, { at: b(5), s: 1.66, y: 232, easing: "linear" },
    { at: b(6.5), s: 1.2, y: 0, easing: "ease-in-out" }, { at: b(11.5), s: 1.26, y: 0, easing: "linear" },
    { at: b(13), s: 1, y: 0, easing: "ease-in-out" }, { at: T, s: 1.04, y: 0, easing: "linear" },
  ];
  // A plane of the world under that camera: `depth` 1 is where the camera looks, less is further
  // away and moves less, so the planes part as the camera travels.
  const plane = (depth, children) => frame({ x: 0, y: 0, width: W, height: H, layout: "none", origin: "center", animate: [
    { property: "scale", keyframes: SHOTS.map(({ at, s, easing }) => ({ at, value: 1 + (s - 1) * depth, easing })) },
    { property: "offsetY", keyframes: SHOTS.map(({ at, y, easing }) => ({ at, value: y * depth, easing })) },
  ] }, children);

  // What is there for a part of the film only: a box with a life of its own. Times inside it
  // count from its `at`; it leaves by its `exit` when its life ends.
  const part = (at, dur, children, w, h) => frame({ x: 0, y: 0, width: w, height: h, layout: "none", at, duration: dur,
    motion: { enter: { from: { y: 40 }, duration: 0.4 }, exit: { to: { y: -40 }, duration: 0.3 } } }, children);

  // The one thing: a window, one node for the whole film. What it shows are its children, laid out
  // in its own pixels: what a part does at the top, the film's line for that part at its foot.
  const SW = 1200, SH = 800, IN = 80, LINE = 600;
  const NAME = "Pure Motion", CHIPS = ["9 seconds", "16:9", "With sound"], STEPS = ["Storybook", "Film", "Sound"];
  const button = k.pill("Try it", { x: IN, y: 330, size: 72, at: 0.5, press: b(3) });
  const window_ = frame({ x: (W - SW) / 2, y: (H - SH) / 2, width: SW, height: SH, layout: "none", radius: 48, background: C.paper, clip: true,
    shadow: { x: 0, y: 36, blur: 90, color: "#1c0b5d26" } }, [
    // 1. describe it: the words are typed into the window's field as the camera comes in on it
    part(0, P2, [
      k.T("Describe your film", { x: IN, y: 60, size: 44, color: C.muted, weight: 600 }),
      rect({ x: IN, y: 140, width: SW - 2 * IN, height: 180, radius: 28, fill: C.field }),
      k.type("A launch reel for my app", { x: IN + 44, y: 182, w: SW - 2 * IN - 88, size: 74, at: b(1), dur: b(2.5), wait: 0.2, blink: 0.8 }),
      // what was asked for lands under it as chips, one a beat: a row the engine lays out
      k.card(CHIPS.map((c, i) => k.pill(c, { size: 44, at: b(3 + i) - 0.06, bg: C.field, color: C.ink })),
        { x: IN, y: 370, layout: "row", gap: 20, padding: 0, bg: C.paper }),
      k.rise("Your idea,", { x: IN, y: LINE, role: "title" }),
    ], SW, SH),
    // 2. watch it build: three steps tick off a beat apart while the count runs up
    part(P2, P3 - P2, [
      ...STEPS.flatMap((s, i) => [
        k.check({ x: IN, y: 70 + i * 140 + 8, size: 76, at: b(i) + 0.12 }),
        k.rise(s, { x: IN + 116, y: 70 + i * 140, size: 76, at: b(i) + 0.12, dur: 0.4 }),
      ]),
      k.count(100, { x: SW - IN - k.width("100%", 190), y: 150, size: 190, at: 0.12, dur: b(3), suffix: "%", color: C.accent }),
      k.rise("in motion.", { x: IN, y: LINE, role: "title", color: C.accent }),
    ], SW, SH),
    // 3. the end: the name lands, the button pops and is pressed, the address is underlined
    part(P3, T - P3, [
      k.rise(NAME, { x: IN, y: 50, size: k.fit(NAME, SW - 2 * IN, 180) }),
      button,
      k.rise("example.com", { x: IN, y: LINE, role: "title", at: 0.75, dur: 0.4 }),
      k.underline({ x: IN, y: LINE + 128, w: k.width("example.com", k.size("title")), at: b(2) }),
    ], SW, SH),
  ]);

  // The world: a far plane of soft shapes on the ground, and the plane the camera looks at, with
  // the window and the pointer that presses its button.
  p.compose(k.scene([
    plane(0.3, [
      rect({ x: -40, y: -120, width: 620, height: 620, radius: 310, fill: C.far }),
      rect({ x: 1260, y: 520, width: 760, height: 760, radius: 380, fill: C.far }),
      rect({ x: 1480, y: 90, width: 240, height: 240, radius: 120, fill: C.blush }),
    ]),
    plane(1, [window_, k.cursor([{ click: button }], { w: W, h: H, leave: T - 0.6 })]),
  ], { w: W, h: H, bg: C.ground, dur: T, push: 1 }), { at: 0, dur: T, name: "film" });

  // the film's sound file: set_soundtrack mixes it from sound.json
  const sound = await p.add("assets/audio/mix.m4a");
  p.cut(sound, { at: 0, dur: T });
};
