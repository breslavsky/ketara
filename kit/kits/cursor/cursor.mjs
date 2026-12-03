// The cursor kit: a pointer that travels to things on the screen and clicks, types, drags or rests on
// them, as a model and nothing else. It knows no runtime: no DOM, no engine, no timeline. A runtime's
// binding draws it (Pure Motion's kit: `k.cursor`; a HyperFrames page: `dom.mjs`) from what `plan`
// returns, so one cursor moves alike in every template.
//
//   import { plan, sample } from "./kits/cursor/cursor.mjs";
//   const c = plan([
//     { at: 1.2, click: { x: 840, y: 610, w: 220, h: 64 } },            // travels there, presses on 1.2 s
//     { at: 2.4, type: { x: 300, y: 400, w: 700, h: 80 }, text: "skinpal.app" },  // clicks into a field, types
//     { at: 4.0, drag: [520, 700], to: [900, 700] },                    // presses at 4.0, drags, lets go on `until`
//     { at: 5.2, move: [960, 300] },                                    // travels only
//   ], { frame: { w: 1920, h: 1080 } });
//   c.tracks.x / .y / .scale / .opacity: keyframes { at, value, easing } of the pointer's tip, seconds
//   c.ripples: [{ at, x, y }]   c.typing: [{ at, dur, text, box }]   c.moments: [{ kind, t, lands, ... }]
//   sample(c, t) -> { x, y, scale, opacity, ripples: [{ x, y, radius, opacity }] }: any frame, by the same curves
//
// A target is a box { x, y, w, h } (its middle is aimed at; a field is clicked a little in from its left
// end) or a point [x, y], in the coordinates of whatever the pointer is drawn in. `at` is when the pointer
// arrives and, for a click, presses: the travel before it is worked out from the distance, faster for a
// short hop, every travel speeding up and slowing down, x and y on two curves so the path bends a little as
// a hand's does. Times that leave too little room for a travel are an error that names the step.

/** The pointers, drawn in a box `w` x `h` with the tip at `tip`; the bindings scale them to `size` px high. */
export const POINTERS = {
  arrow: { w: 26, h: 32, tip: [3, 2], d: "M3 2 L3 26.5 L9.2 20.6 L13.6 30.4 L17.6 28.6 L13.2 19 L21.6 19 Z", fill: "#0b1220", stroke: "#ffffff", line: 2 },
  hand: {
    w: 28, h: 32, tip: [11, 2],
    d: "M9 3.5 C9 2.1 10.1 1 11.5 1 C12.9 1 14 2.1 14 3.5 L14 13 L15 13 L15 10.8 C15 9.6 16 8.6 17.2 8.6 C18.4 8.6 19.4 9.6 19.4 10.8 L19.4 13.6 "
      + "L20.2 13.6 L20.2 12.2 C20.2 11 21.2 10 22.4 10 C23.6 10 24.6 11 24.6 12.2 L24.6 15 L25 15 C26.2 15 27 15.9 27 17.1 L27 22.5 "
      + "C27 27.2 23.4 31 18.8 31 L15.6 31 C12.4 31 9.6 29.2 8.1 26.4 L3.4 17.6 C2.8 16.4 3.3 15 4.5 14.4 C5.6 13.9 6.9 14.3 7.6 15.3 L9 17.4 Z",
    fill: "#ffffff", stroke: "#0b1220", line: 1.6,
  },
  finger: { w: 32, h: 32, tip: [16, 16], round: true, fill: "rgba(255,255,255,0.55)", stroke: "rgba(11,18,32,0.35)", line: 2 },
};

/** Curves as CSS cubic-bezier handles: every move speeds up and slows down, none starts or ends at full speed. */
export const CURVES = {
  travelX: [0.45, 0, 0.25, 1],
  travelY: [0.3, 0, 0.45, 1],
  press: [0.4, 0, 0.6, 1],
  fade: [0.42, 0, 0.58, 1],
};

const PRESS_IN = 0.07;      // seconds the pointer takes to press down
const PRESS_OUT = 0.14;     // ...and to come back up
const PRESSED = 0.86;       // its scale while pressed
const RIPPLE = 0.42;        // how long a click's ring grows and fades
const SETTLE = 0.06;        // a pointer rests this long on a thing before it presses
const LETTER = 0.055;       // seconds a typed letter takes
const FADE = 0.22;          // the pointer comes in and leaves over this long
const MIN_TRAVEL = 0.16;    // the shortest travel a hand makes; less room than this between two steps is an error
const BLINK = 0.53;         // a text caret is on this long, then off as long
const AFTER = 1.06;         // a caret blinks this long after the last letter, unless the pointer clicks elsewhere first
const REST = 0.26;          // after clicking into a field the hand moves aside this long, off the line it types on

const r3 = (v) => Math.round(v * 1000) / 1000;
const r1 = (v) => Math.round(v * 10) / 10;

function point(target, how) {
  if (Array.isArray(target) && target.length === 2 && target.every(Number.isFinite)) return [target[0], target[1]];
  if (target && [target.x, target.y].every(Number.isFinite)) {
    const w = Number.isFinite(target.w) ? target.w : 0, h = Number.isFinite(target.h) ? target.h : 0;
    // A field is clicked a little in from where its text starts, a button in its middle.
    if (how === "type") return [target.x + Math.min(w * 0.18, h * 1.2), target.y + h / 2];
    return [target.x + w / 2, target.y + h / 2];
  }
  return null;
}

/** How long a hand takes to travel `distance` px on a frame whose diagonal is `diagonal`: a short hop quickly, across the
 *  frame in about two thirds of a second; `speed` above 1 is quicker. */
export function travelTime(distance, diagonal, speed = 1) {
  const share = Math.min(1, Math.max(0, distance / Math.max(1, diagonal)));
  return r3((0.24 + 0.5 * Math.sqrt(share)) / Math.max(0.25, speed));
}

function what(step) {
  for (const kind of ["click", "type", "drag", "hover", "move"]) if (step[kind] !== undefined) return kind;
  return null;
}

/** The cursor of `steps` (see the head of this file). options: frame {w, h} (needed for the default entry and the
 *  travel times), from (where the pointer enters: a point or a box; default the lower right of the frame), pointer
 *  ("arrow" | "hand" | "finger"), size (px high, default 4.5% of the frame's height), speed (travel, 1), leave
 *  (seconds when it fades out; default: it stays). */
export function plan(steps, options = {}) {
  if (!Array.isArray(steps) || !steps.length) throw new Error("cursor: give it steps: [{ at, click | type | drag | hover | move: <a box or [x, y]> }]");
  const frame = options.frame || {};
  if (![frame.w, frame.h].every((v) => Number.isFinite(v) && v > 0)) throw new Error("cursor: give it the frame it moves in: { frame: { w, h } }");
  const pointer = options.pointer || "arrow";
  if (!POINTERS[pointer]) throw new Error(`cursor: no pointer "${pointer}": ${Object.keys(POINTERS).join(", ")}`);
  const size = options.size ?? Math.round(frame.h * 0.045);
  const speed = options.speed ?? 1;
  const diagonal = Math.hypot(frame.w, frame.h);
  const list = steps.map((s, i) => ({ ...s, n: i + 1, kind: what(s) })).sort((a, b) => a.at - b.at);
  for (const s of list) {
    if (!s.kind) throw new Error(`cursor: step ${s.n} says nothing to do: give it click, type, drag, hover or move`);
    if (!Number.isFinite(s.at) || s.at < 0) throw new Error(`cursor: step ${s.n} has no time: give it at, in seconds`);
    s.point = point(s[s.kind], s.kind);
    if (!s.point) throw new Error(`cursor: step ${s.n}: its ${s.kind} is a box { x, y, w, h } or a point [x, y]`);
    if (s.kind === "drag") {
      s.end = point(s.to, "drag");
      if (!s.end) throw new Error(`cursor: step ${s.n} drags: give it to, a box or a point`);
      s.until = s.until ?? r3(s.at + PRESS_IN + travelTime(Math.hypot(s.end[0] - s.point[0], s.end[1] - s.point[1]), diagonal, speed * 0.8));
      if (!(s.until > s.at + PRESS_IN)) throw new Error(`cursor: step ${s.n} lets go at ${s.until} s, before it has pressed (${r3(s.at + PRESS_IN)} s)`);
    }
    if (s.kind === "type" && typeof s.text !== "string") throw new Error(`cursor: step ${s.n} types: give it text`);
    for (const [x, y] of [s.point, s.end].filter(Boolean)) {
      if (x < 0 || y < 0 || x > frame.w || y > frame.h) throw new Error(`cursor: step ${s.n} aims at ${r1(x)}, ${r1(y)}, outside the frame of ${frame.w} x ${frame.h}`);
    }
  }

  let start = point(options.from, "move") || [frame.w * 0.82, frame.h * 0.9];
  const X = [], Y = [], S = [], O = [], ripples = [], typing = [], moments = [], drags = [];
  const first = list[0];
  // A first step too early for a hand to come in from the edge (a click 0.2 s into a scene): the pointer comes in
  // nearer it, as far off as the time it has lets it travel, or over the thing itself when it has no time to travel.
  const room = first.at - (first.kind === "move" || first.kind === "hover" ? 0 : SETTLE) - FADE * 0.5, away = Math.hypot(start[0] - first.point[0], start[1] - first.point[1]);
  if (away > 0.5 && room < travelTime(away, diagonal, speed)) {
    const share = Math.max(0, (Math.max(room, MIN_TRAVEL) * speed - 0.24) / 0.5) ** 2;
    const near = room < MIN_TRAVEL ? 0 : Math.min(away, Math.max(share * diagonal, diagonal * 0.03));
    start = [first.point[0] + (start[0] - first.point[0]) * near / away, first.point[1] + (start[1] - first.point[1]) * near / away];
  }
  let here = start, free = 0;   // where the pointer is, and from when it may leave
  const firstTravel = travelTime(Math.hypot(first.point[0] - here[0], first.point[1] - here[1]), diagonal, speed);
  const appear = Math.max(0, first.at - SETTLE - firstTravel - FADE);
  X.push({ at: 0, value: r1(here[0]), easing: "hold" });
  Y.push({ at: 0, value: r1(here[1]), easing: "hold" });
  S.push({ at: 0, value: 1, easing: "hold" });
  O.push({ at: 0, value: 0, easing: "hold" }, { at: r3(appear), value: 0, easing: CURVES.fade }, { at: r3(appear + FADE), value: 1, easing: "hold" });
  free = appear + FADE * 0.5;

  const travel = (to, arrive, s, slower = 1) => {
    const distance = Math.hypot(to[0] - here[0], to[1] - here[1]);
    if (distance < 0.5) { here = to; return; }
    const want = travelTime(distance, diagonal, speed / slower);
    // Never quicker than a hand, but as quick as that when the time is short: a hop that wants less than the
    // shortest travel takes the shortest travel, and the room left is the only limit.
    const leave = Math.max(free, arrive - Math.max(want, MIN_TRAVEL));
    if (arrive - leave < MIN_TRAVEL - 1e-6) {
      throw new Error(`cursor: step ${s.n} at ${s.at} s leaves the pointer ${r3(Math.max(0, arrive - free))} s to travel ${Math.round(distance)} px, `
        + `and a hand needs ${want} s (at least ${MIN_TRAVEL}): give it ${r3(free + want + (arrive - s.at))} s or later, or aim nearer`);
    }
    X.push({ at: r3(leave), value: r1(here[0]), easing: CURVES.travelX }, { at: r3(arrive), value: r1(to[0]), easing: "hold" });
    Y.push({ at: r3(leave), value: r1(here[1]), easing: CURVES.travelY }, { at: r3(arrive), value: r1(to[1]), easing: "hold" });
    moments.push({ kind: "move", t: r3(leave), lands: r3(arrive), step: s.n });
    here = to;
  };
  const press = (at, s, hold = 0) => {
    S.push({ at: r3(at - PRESS_IN), value: 1, easing: CURVES.press }, { at: r3(at), value: PRESSED, easing: "hold" },
      { at: r3(at + hold), value: PRESSED, easing: CURVES.press }, { at: r3(at + hold + PRESS_OUT), value: 1, easing: "hold" });
    ripples.push({ at: r3(at), x: r1(here[0]), y: r1(here[1]) });
    moments.push({ kind: "click", t: r3(at - PRESS_IN), lands: r3(at), step: s.n });
  };

  for (const s of list) {
    const presses = s.kind === "click" || s.kind === "type" || s.kind === "drag";
    travel(s.point, presses ? s.at - SETTLE : s.at, s);
    if (s.kind === "click") {
      press(s.at, s);
      free = s.at + PRESS_OUT;
    } else if (s.kind === "type") {
      press(s.at, s);
      const begin = r3(s.at + PRESS_OUT + 0.04), dur = r3(Math.max(LETTER, [...s.text].length * (s.letter ?? LETTER)));
      // The caret blinks from the click, stands behind the letters while they come, and blinks after them until the
      // pointer clicks somewhere else (the field loses its focus) or for two blinks.
      const next = list.find((o) => o.at > s.at && o.kind !== "move" && o.kind !== "hover");
      typing.push({ at: begin, dur, text: s.text, box: s.type, step: s.n, caret: { from: r3(s.at), until: r3(next ? next.at - SETTLE : begin + dur + AFTER) } });
      moments.push({ kind: "type", t: begin, lands: r3(begin + dur), keys: [...s.text.replace(/\s/gu, "")].length, label: s.text, step: s.n });
      free = s.at + PRESS_OUT;
      if (s.rest !== false) {
        // A hand that clicked into a field moves aside, below and right of the line, so the letters are not under it.
        const aside = [Math.min(frame.w - size, here[0] + size * 1.6), Math.min(frame.h - size, here[1] + size * 2.2)];
        X.push({ at: r3(free), value: r1(here[0]), easing: CURVES.travelX }, { at: r3(free + REST), value: r1(aside[0]), easing: "hold" });
        Y.push({ at: r3(free), value: r1(here[1]), easing: CURVES.travelY }, { at: r3(free + REST), value: r1(aside[1]), easing: "hold" });
        here = aside;
        free += REST;
      }
    } else if (s.kind === "drag") {
      press(s.at, s, Math.max(0, s.until - s.at));
      const from = here;
      X.push({ at: r3(s.at + PRESS_IN), value: r1(from[0]), easing: CURVES.travelX }, { at: r3(s.until), value: r1(s.end[0]), easing: "hold" });
      Y.push({ at: r3(s.at + PRESS_IN), value: r1(from[1]), easing: CURVES.travelX }, { at: r3(s.until), value: r1(s.end[1]), easing: "hold" });
      moments.push({ kind: "drag", t: r3(s.at + PRESS_IN), lands: r3(s.until), step: s.n });
      drags.push({ at: r3(s.at), until: r3(s.until), x: r1(from[0]), y: r1(from[1]), x2: r1(s.end[0]), y2: r1(s.end[1]) });
      here = s.end;
      free = s.until + PRESS_OUT;
    } else {
      free = s.at;
    }
  }
  const end = r3(Math.max(free, ...ripples.map((r) => r.at + RIPPLE), ...typing.map((t) => t.at + t.dur)));
  if (options.leave != null) {
    if (options.leave < free) throw new Error(`cursor: it leaves at ${options.leave} s, before its last step is done (${r3(free)} s)`);
    O.push({ at: r3(options.leave), value: 1, easing: CURVES.fade }, { at: r3(options.leave + FADE), value: 0, easing: "hold" });
  }
  // Two keys at one time with one value are one: the later, whose curve is the one that leaves it.
  const tidy = (keys) => keys.sort((a, b) => a.at - b.at).filter((k, i, all) => !(i + 1 < all.length && all[i + 1].at === k.at && all[i + 1].value === k.value));
  return {
    pointer, size, frame: { w: frame.w, h: frame.h }, start: r3(appear), end: options.leave != null ? r3(options.leave + FADE) : end,
    tracks: { x: tidy(X), y: tidy(Y), scale: tidy(S), opacity: tidy(O) },
    ripples, ripple: { dur: RIPPLE, radius: r1(size * 0.9) }, typing, drags, moments: moments.sort((a, b) => a.t - b.t),
  };
}

// ---- reading a plan at any time, by the same curves an engine draws (CSS cubic-bezier) ----

function bezier([x1, y1, x2, y2]) {
  const at = (a, b, t) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  const slope = (a, b, t) => 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const d = at(x1, x2, t) - x, s = slope(x1, x2, t);
      if (Math.abs(d) < 1e-6) break;
      if (Math.abs(s) < 1e-6) break;
      t -= d / s;
    }
    if (t < 0 || t > 1 || Math.abs(at(x1, x2, t) - x) > 1e-4) {   // Newton strayed: halve the interval
      let lo = 0, hi = 1;
      t = x;
      for (let i = 0; i < 30; i++) { const v = at(x1, x2, t); if (Math.abs(v - x) < 1e-6) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    }
    return at(y1, y2, t);
  };
}

/** The value of keyframes `keys` at `t`: the curve that leaves a keyframe takes it to the next one; "hold" keeps it. */
export function valueAt(keys, t) {
  if (!keys.length) return undefined;
  if (t <= keys[0].at) return keys[0].value;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t < b.at) {
      if (a.easing === "hold" || b.at <= a.at) return a.value;
      const u = (t - a.at) / (b.at - a.at);
      const e = Array.isArray(a.easing) ? bezier(a.easing)(u) : u;
      return a.value + (b.value - a.value) * e;
    }
  }
  return keys[keys.length - 1].value;
}

/** Where the pointer is and how it looks at `t`, with the rings of the clicks around then. */
export function sample(c, t) {
  const ring = bezier(CURVES.fade);
  return {
    x: valueAt(c.tracks.x, t), y: valueAt(c.tracks.y, t), scale: valueAt(c.tracks.scale, t), opacity: valueAt(c.tracks.opacity, t),
    ripples: c.ripples.filter((r) => t >= r.at && t < r.at + c.ripple.dur).map((r) => {
      const u = ring((t - r.at) / c.ripple.dur);
      return { x: r.x, y: r.y, radius: c.ripple.radius * (0.3 + 0.7 * u), opacity: 0.45 * (1 - u) };
    }),
  };
}

/** The letters of each typed text shown at `t`. */
export function typedAt(c, t) {
  return c.typing.map((k) => {
    const letters = [...k.text], shown = t < k.at ? 0 : Math.min(letters.length, Math.floor((t - k.at) / (k.dur / letters.length)) + 1);
    return { ...k, shown: letters.slice(0, shown).join(""), caretOn: caretOn(k, t) };
  });
}

/** The caret's blinks of a typed text as hold keyframes of its opacity: off, then on and off by halves of a blink from
 *  the click, on while the letters come, blinking after them, off when the field loses its focus. A pure function of the
 *  plan, so every binding blinks alike. */
export function caretKeys(k) {
  const keys = [{ at: 0, value: 0, easing: "hold" }];
  const blink = (from, to) => {
    for (let t = from, on = 1; t < to - 1e-6; t += BLINK, on = 1 - on) keys.push({ at: r3(t), value: on, easing: "hold" });
  };
  const { from, until } = k.caret || { from: k.at, until: k.at + k.dur + AFTER };
  blink(from, Math.min(k.at, until));
  if (until > k.at) keys.push({ at: r3(k.at), value: 1, easing: "hold" });
  blink(k.at + k.dur, until);
  keys.push({ at: r3(Math.max(until, k.at)), value: 0, easing: "hold" });
  return keys.filter((key, i, all) => !(i + 1 < all.length && all[i + 1].at === key.at));
}

/** Whether a typed text's caret shows at `t`. */
export function caretOn(k, t) {
  return valueAt(caretKeys(k), t) === 1;
}
