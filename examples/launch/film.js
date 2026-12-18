// Launch film: a habit tracker in 16 seconds, vertical. The scenes stand on the places music-sync laid on the
// track (music.py lay ... --places 6); every move inside them lands on its beats.
import { kit, beats } from "./lib/kit.js";
import { fx } from "./lib/fx.js";

export default async (ctx) => {
  const { rect } = ctx;
  const W = 1080, H = 1920, PAD = 96;
  const C = { night: "#0c0d10", ink: "#f3f1ea", lime: "#d4ff3a", deep: "#16181d", muted: "#8b8f98" };
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: C.night });
  const display = await p.add("assets/fonts/bricolage-grotesque/bricolage-grotesque-all-normal.woff2");
  const ui = await p.add("assets/fonts/geist/geist-all-normal.woff2");
  const k = kit(ctx, { font: display, weight: 700, ink: C.ink, accent: C.lime, muted: C.muted, frame: { w: W, h: H } });
  const u = kit(ctx, { font: ui, weight: 500, ink: "#111216", accent: C.lime, muted: "#6b6f78", frame: { w: W, h: H } });
  const x = fx(ctx, { w: W, h: H, accent: C.lime, night: C.night });
  const b = beats(122, 0);
  // the places of the track (derived/track/nu-disco-promo-from-drop-16s.cut.json)
  const P = [0, 1.93, 3.93, 7.37, 9.8, 13.77, 16];
  const len = (i) => P[i + 1] - P[i];

  // 0. the promise, readable from frame 0
  p.compose(k.scene([
    k.backdrop({ look: "night", dur: len(0), lightAt: { x: 0.7, y: 0.25 } }),
    k.T("You said", { x: PAD, y: 780, size: 150 }),
    x.whip(k.T("every day.", { x: PAD, y: 960, size: 150, color: C.lime }), { at: 0.5 - 0.12, from: W * 0.6 }),
  ], { w: W, h: H, bg: C.night, dur: len(0) }), { at: P[0], dur: len(0), name: "promise" });

  // 1. the fall; a bar of lime sweeps over and is the next ground
  p.compose(k.scene([
    k.backdrop({ look: "night", dur: len(1), lightAt: { x: 0.3, y: 0.3 } }),
    k.rise("Then Tuesday\nhappened.", { x: PAD, y: 820, size: 140, stagger: 0.25 }),
    x.bar({ at: len(1) - 0.2, dur: 0.18 }),
  ], { w: W, h: H, bg: C.night, dur: len(1) }), { at: P[1], dur: len(1), name: "tuesday" });

  // 2. the app: one card that turns from a reminder into today's list, a habit ticked by a tap
  const t2 = (n) => b(n) - P[2];   // a beat of the film, on this scene's clock
  const done = u.check({ x: W / 2 - 70, y: 1450, size: 140, at: t2(13), bg: "#111216", color: C.lime, clicked: true });
  const today = k.morph([
    { at: 0, card: u.pill("Time for your run", { icon: "bell", role: "body", bg: "#111216", color: "#ffffff" }) },
    { at: t2(10), turn: 0.4, card: u.card([
      u.T("Today", { role: "title", hug: true }),
      u.item("Run", "5 km", { icon: "footprints", iconSize: 56, iconColor: "#111216", leftRole: "body", rightRole: "body" }),
      u.item("Read", "20 pages", { icon: "book-open", iconSize: 56, iconColor: "#111216", leftRole: "body", rightRole: "body" }),
      u.item("Phone down", "11 pm", { icon: "smartphone", iconSize: 56, iconColor: "#111216", leftRole: "body", rightRole: "body" }),
    ], { w: 880, padding: 56, gap: 34, bg: "#ffffff", radius: 52 }) },
  ], { shadow: "#00000055" });
  p.compose(k.scene([
    k.T("One tap.", { x: PAD, y: 300, size: 130, color: "#111216" }),
    today,
    done,
    k.cursor([{ click: done }], { w: W, h: H, pointer: "finger", leave: len(2) - 0.3 }),
  ], { w: W, h: H, bg: C.lime, dur: len(2) }), { at: P[2], dur: len(2), name: "today" });

  // 3. the streak counts up
  const t3 = (n) => b(n) - P[3];
  p.compose(k.scene([
    k.backdrop({ look: "night", dur: len(3), lightAt: { x: 0.5, y: 0.42 } }),
    k.count(47, { x: 0, y: 640, w: W, size: 420, align: "center", color: C.lime, at: 0.05, dur: t3(18) - 0.05 }),
    k.rise("days in a row", { x: 0, y: 1160, w: W, size: 96, align: "center", at: t3(17) }),
  ], { w: W, h: H, bg: C.night, dur: len(3) }), { at: P[3], dur: len(3), name: "streak" });

  // 4. the week drawn as a line, the icons turning on the beats
  const t4 = (n) => b(n) - P[4];
  p.compose(k.scene([
    k.backdrop({ look: "night", dur: len(4), lightAt: { x: 0.3, y: 0.2 } }),
    k.rise("Watch it\nstick.", { x: PAD, y: 440, size: 140, stagger: 0.2 }),
    k.draw("M0 420 C110 400 160 300 260 320 C360 340 400 200 520 210 C640 220 700 90 888 40", {
      x: PAD, y: 900, w: W - 2 * PAD, h: 460, color: C.lime, width: 14, at: t4(21), dur: t4(25) - t4(21) }),
    k.icons(["flame", "trophy", "award"], { x: W - PAD - 150, y: 1520, size: 150, at: t4(21), every: b(2), color: C.lime, until: len(4) }),
    k.T("Mon", { x: PAD, y: 1400, size: 44, color: C.muted, weight: 500 }),
    k.T("Sun", { x: W - PAD - 90, y: 1400, size: 44, color: C.muted, weight: 500 }),
  ], { w: W, h: H, bg: C.night, dur: len(4) }), { at: P[4], dur: len(4), name: "week" });

  // 5. the name and the button
  const t5 = (n) => b(n) - P[5];
  const get = k.pill("Get it free", { x: PAD, y: 1250, size: 72, bg: C.lime, color: "#111216", at: t5(29), press: t5(31) });
  p.compose(k.scene([
    k.backdrop({ look: "night", dur: len(5), lightAt: { x: 0.25, y: 0.35 } }),
    k.T("Tally", { x: PAD, y: 760, size: 300, color: C.lime }),
    k.rise("Habits that stick.", { x: PAD, y: 1070, size: 84, at: t5(28.5) }),
    get,
    k.cursor([{ click: get }], { w: W, h: H, pointer: "finger", leave: len(5) - 0.2 }),
  ], { w: W, h: H, bg: C.night, dur: len(5) }), { at: P[5], dur: len(5), name: "end" });

  p.compose(k.grade({ grain: { amount: 0.05 } }), { at: 0, dur: P[6], name: "grade" });
  const music = await p.add("assets/audio/nu-disco-promo-from-drop-16s.m4a");
  p.cut(music, { at: 0, dur: P[6] });
};
