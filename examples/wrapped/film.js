// One film per runner: a running club's year in review, made from a table (people.json). The same script builds
// every member's film: WHO=kenji node runner/build.mjs examples/wrapped ... Each takes the member's own numbers,
// colour and badge. The scenes stand on the places music-sync laid on the track (--places 5).
import fs from "node:fs";
import { kit, beats } from "./lib/kit.js";
import { fx } from "./lib/fx.js";

const people = JSON.parse(fs.readFileSync("people.json", "utf8"));
const who = people.find((m) => m.id === (process.env.WHO || people[0].id));

export default async (ctx) => {
  const W = 1080, H = 1920, PAD = 96;
  const C = { ground: who.ground, ink: "#f6f3ee", accent: who.accent, muted: "#a39f98" };
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: C.ground });
  const display = await p.add("assets/fonts/unbounded/unbounded-all-normal.woff2");
  const ui = await p.add("assets/fonts/geist/geist-all-normal.woff2");
  const k = kit(ctx, { font: display, weight: 800, ink: C.ink, accent: C.accent, muted: C.muted, frame: { w: W, h: H } });
  const u = kit(ctx, { font: ui, weight: 500, ink: C.ink, accent: C.accent, muted: C.muted, frame: { w: W, h: H } });
  const x = fx(ctx, { w: W, h: H, accent: C.accent, night: C.ground });
  const b = beats(122, 0);
  const P = [0, 2.7, 4.67, 6.63, 10.2, 12];   // derived/track/afro-house-promo-from-drop-12s.cut.json
  const len = (i) => P[i + 1] - P[i], on = (i, n) => b(n) - P[i];
  const ground = (i, at) => k.backdrop({ look: "night", dur: len(i), color: C.ground, light: C.accent, lightAt: at });

  // 0. the year, and the member's name whips in
  p.compose(k.scene([
    ground(0, { x: 0.8, y: 0.2 }),
    k.T("Your 2026", { x: PAD, y: 700, size: 96, color: C.muted, weight: 600 }),
    x.whip(k.T(`${who.name}.`, { x: PAD, y: 820, size: k.fit(`${who.name}.`, W - 2 * PAD, 200), color: C.accent }), { at: on(0, 1) - 0.12, from: W * 0.6 }),
    x.bar({ at: len(0) - 0.2, dur: 0.18 }),
  ], { w: W, h: H, bg: C.ground, dur: len(0) }), { at: P[0], dur: len(0), name: "name" });

  // 1. the distance, on the accent
  p.compose(k.scene([
    k.count(who.km, { x: 0, y: 700, w: W, size: k.fit(who.km.toLocaleString("en"), W - 2 * PAD, 300), align: "center", color: C.ground, thousands: ",", at: 0, dur: len(1) - 0.4 }),
    k.rise("kilometres", { x: 0, y: 1060, w: W, size: 80, align: "center", color: C.ground, at: on(1, 7) }),
  ], { w: W, h: H, bg: C.accent, dur: len(1) }), { at: P[1], dur: len(1), name: "distance" });

  // 2. the longest streak
  p.compose(k.scene([
    ground(2, { x: 0.2, y: 0.3 }),
    k.T("Longest streak", { x: PAD, y: 620, size: 72, color: C.muted, weight: 600 }),
    k.count(who.streak, { x: PAD, y: 730, size: 340, color: C.accent, at: 0.05, dur: 1.1, suffix: "" }),
    k.rise("days, no excuses", { x: PAD, y: 1140, size: 72, at: on(2, 12) }),
  ], { w: W, h: H, bg: C.ground, dur: len(2) }), { at: P[2], dur: len(2), name: "streak" });

  // 3. the year as a card, row by row on the beats
  const card = u.card([
    u.T("Your year", { role: "title", hug: true }),
    u.item("Runs", String(who.runs), { icon: "footprints", iconSize: 56, iconColor: C.accent, leftRole: "body", rightRole: "body" }),
    u.item("Before 7 am", String(who.early), { icon: "sunrise", iconSize: 56, iconColor: C.accent, leftRole: "body", rightRole: "body" }),
    u.item("Favourite day", who.day, { icon: "calendar-heart", iconSize: 56, iconColor: C.accent, leftRole: "body", rightRole: "body" }),
  ], { x: PAD, y: 640, w: W - 2 * PAD, padding: 60, gap: 40, bg: "#ffffff14", radius: 56, at: 0, from: "bottom" });
  p.compose(k.scene([
    ground(3, { x: 0.5, y: 0.4 }),
    card,
  ], { w: W, h: H, bg: C.ground, dur: len(3) }), { at: P[3], dur: len(3), name: "year" });

  // 4. the member's badge, a shape that turns into their own
  const shapes = ["circle", "square", who.shape];
  p.compose(k.scene([
    ground(4, { x: 0.5, y: 0.3 }),
    k.shapes(shapes, { x: W / 2, y: 640, size: 300, at: 0, every: b(1), colors: [C.muted, C.ink, C.accent], until: len(4) }),
    k.T("You are a", { x: 0, y: 1000, w: W, size: 64, align: "center", color: C.muted, weight: 600 }),
    k.rise(who.title, { x: 0, y: 1090, w: W, size: k.fit(who.title, W - 2 * PAD, 110), align: "center", color: C.accent, at: on(4, 22) }),
  ], { w: W, h: H, bg: C.ground, dur: len(4) }), { at: P[4], dur: len(4), name: "badge" });

  p.compose(k.grade({ grain: { amount: 0.05 } }), { at: 0, dur: P[5], name: "grade" });
  const music = await p.add("assets/audio/afro-house-promo-from-drop-12s.m4a");
  p.cut(music, { at: 0, dur: P[5] });
};
