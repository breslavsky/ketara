// Many small films in one run, for holding one engine to another where a whole film is too coarse: each case is
// one project with one or two calls, and what comes of it is printed as `CASE <name> {"doc": ...}` or
// `CASE <name> {"error": "..."}`. Most cases are mistakes: what matters is that both engines refuse them in the
// same words, which is what an agent reads. Run by tests/test_engine.py with each engine's launcher:
//   BENCH_CASES_OUT=<dir> BENCH_ASSETS=<corpus/assets> BENCH_FONT=<a .woff2> node <launcher> build cases.mjs
import path from "node:path";

const OUT = process.env.BENCH_CASES_OUT, ASSETS = process.env.BENCH_ASSETS, FONT = process.env.BENCH_FONT;
const box = (more = {}) => ({ x: 40, y: 40, width: 100, height: 100, fill: "#e9177d", ...more });
const one = (c, node, call = {}) => (p) => p.compose(c.frame({ width: 640, height: 360, layout: "none" }, [node]), { at: 0, dur: 1, ...call });
const bare = (nodes, call = {}) => (p) => p.compose(nodes, { at: 0, dur: 1, ...call });
const anim = (c, animate) => one(c, c.rect(box({ animate })));
const motion = (c, m, children = []) => one(c, c.frame({ x: 40, y: 40, width: 200, height: 100, layout: "none", background: "#e9177d", motion: m }, children));

const CASES = (c, a) => ({
  // ---- what is built
  "ok-rect": one(c, c.rect(box({ radius: 20, strokeColor: "#ffffff", strokeWidth: 4, opacity: 0.5 }))),
  "ok-two-nodes": bare([c.rect(box()), c.rect(box({ x: 200 }))], { name: "pair" }),
  "ok-named-node": bare([c.rect(box({ name: "the box" }))]),
  "ok-group-box": one(c, c.group({ x: 100, y: 50, width: 300, height: 200, origin: "center", name: "g" }, [c.rect(box())])),
  "ok-text-defaults": one(c, c.text("Hello", { typography: { fontAssetId: a.font.id } })),
  "ok-text-long-name": one(c, c.text("A first line that is longer than forty characters in all\nand a second", { typography: { fontAssetId: a.font.id }, width: 500 })),
  "ok-media-width": one(c, c.media({ file: a.picture, x: 0, y: 0, width: 320 })),
  "ok-media-mask": one(c, c.media({ file: a.picture, x: 0, y: 0, width: 320, height: 100, fit: "cover", radius: 20, mask: { x: 10, y: 10, width: 100, height: 50, radius: 8, feather: 2 } })),
  "ok-media-path-mask": one(c, c.media({ file: a.picture, x: 0, y: 0, width: 320, mask: { d: "M10 10 L100 10 L50 80 Z" } })),
  "ok-frame-layout": one(c, c.frame({ x: 10, y: 10, width: 400, height: 200, layout: "row", gap: 10, padding: 8, wrap: true, justify: "center", background: "#17142d" },
    [c.rect({ width: 50, height: 50, fill: "#fff" }), c.media({ file: a.picture, width: 100, height: 60, radius: 6, animate: [{ property: "opacity", from: 0, to: 1, duration: 0.5 }] })])),
  "ok-frame-grid": one(c, c.frame({ width: 400, height: 200, layout: "grid", columns: 3, rowGap: 4 }, [c.rect({ width: 50, height: 50, fill: "#fff" })])),
  "ok-frame-child-times": one(c, c.frame({ width: 400, height: 200, layout: "none", duration: 0.8 }, [c.rect(box({ at: 0.2, duration: 0.4 }))])),
  "ok-sequence-gap": bare([c.sequence({ gap: 0.1, name: "s" }, [c.rect(box({ duration: 0.3, transition: { duration: 0.2 } })), c.rect(box({ duration: 0.3 }))])]),
  "ok-chain-repeat": anim(c, [{ property: "offsetX", repeat: 2, keyframes: [{ at: 0, value: 0 }, { at: 0.2, value: 9, easing: [0.1, 0.2, 0.3, 0.4] }, { at: 0.4, value: 0 }] }]),
  "ok-stacked-offsets": anim(c, [{ property: "offsetX", from: 0, to: 10, duration: 0.5 }, { property: "offsetX", from: 0, to: 5, at: 0.5, duration: 0.5 }]),
  "ok-effect-param": one(c, c.rect(box({ effects: [{ kind: "blur", params: { px: 2 } }], shadow: { blur: 4 },
    animate: [{ property: "effectParam", effectIndex: 0, effectParam: "px", from: 2, to: 9, duration: 1 }] }))),
  "ok-motion-blur-true": one(c, c.rect(box({ motionBlur: true, blendMode: "screen" }))),
  "ok-matte-invert": bare([c.rect(box({ name: "hole" })), c.rect(box({ x: 0, matte: { source: "hole", invert: true } }))]),
  "ok-camera": bare([c.rect(box({ z: 0 })), c.rect(box({ z: 500, at: 0.2, duration: 0.6 }))], { camera: { focal: 500, keyframes: [{ at: 0 }, { at: 0.5, x: 50, dolly: 100, easing: "house" }, { at: 1, y: 20, easing: "linear" }] } }),
  "ok-cut": async (p) => { p.cut(a.picture, { dur: 0.5 }); p.cut(a.picture, { dur: 0.5, fit: "contain" }); p.compose(c.rect(box()), { dur: 0.4 }); p.compose(c.rect(box()), { at: 0.1, dur: 0.4 }); },
  "ok-cut-clip": async (p) => { p.cut(a.clip, { from: 0.5 }); p.cut(a.clip, { at: 3, dur: 1, fit: "fill" }); },
  "ok-motion-phases": motion(c, { poses: { off: { x: -40 } }, enter: { from: "off", duration: 0.2 }, settle: { to: { scale: 1.1 }, duration: 0.2, easing: [0.3, 1.4, 0.5, 1] }, exit: { to: { y: 30 }, duration: 0.2 } }),
  "ok-motion-steps": motion(c, { enter: { from: { rotation: 90 }, duration: 0.5, easing: { kind: "steps", count: 5 } } }),
  "ok-adjustment-box": bare([c.rect(box()), c.adjustment({ x: 10, y: 10, width: 100, height: 80, radius: 12, effects: [{ kind: "blur", params: { px: 6 } }] })]),
  "ok-icon": one(c, c.icon("download", { x: 10, y: 10, size: 96, color: "#e9177d", strokeWidth: 1.5 })),
  // ---- the project and its calls
  "bad-project-size": () => c.project({ size: "big" }),
  "bad-project-key": () => c.project({ sise: "640x360" }),
  "bad-compose-empty": (p) => p.compose([], { at: 0, dur: 1 }),
  "bad-compose-dur": (p) => p.compose(c.rect(box()), { at: 0, dur: 0 }),
  "bad-cut-long": (p) => p.cut(a.clip, { dur: 9 }),
  "bad-media-path": bare([c.media({ file: "picture.png", x: 0, y: 0, width: 100 })]),
  "bad-icon": () => c.icon("downlod"),
  // ---- nodes
  "bad-kind": bare([{ kind: "circle" }]),
  "bad-node-outside": bare([c.rect(box({ at: 0.5, duration: 1 }))]),
  "bad-rect-width": one(c, c.rect(box({ width: 0 }))),
  "bad-rect-stroke": one(c, c.rect(box({ stroke: { width: 2 } }))),
  "bad-rect-opacity": one(c, c.rect(box({ opacity: 2 }))),
  "bad-fill-stops": one(c, c.rect(box({ fill: { kind: "linear", stops: [{ offset: 0, color: "#fff" }] } }))),
  "bad-fill-offset": one(c, c.rect(box({ fill: { kind: "radial", stops: [{ offset: 0, color: "#fff" }, { offset: 50, color: "#000" }] } }))),
  "bad-fill-kind": one(c, c.rect(box({ fill: { kind: "conic", stops: [] } }))),
  "bad-text-fill": one(c, c.text("Hi", { fill: "#fff" })),
  "bad-text-empty": one(c, c.text("")),
  "bad-text-align": one(c, c.text("Hi", { align: "justify" })),
  "bad-typography-id": one(c, c.text("Hi", { typography: { fontAssetId: "nope" } })),
  "ok-count": one(c, c.text("4,003", { typography: { fontAssetId: a.font.id }, count: { thousands: "," }, animate: [{ property: "number", from: 0, to: 4003, duration: 1 }] })),
  "bad-count-field": one(c, c.text("4,003", { count: { separator: "," } })),
  "bad-count-decimals": one(c, c.text("4,003", { count: { decimals: 9 } })),
  "bad-number-without-count": one(c, c.text("4,003", { animate: [{ property: "number", from: 0, to: 4003, duration: 1 }] })),
  "ok-draw": one(c, c.path({ d: "M0 0 L10 10", width: 10, height: 10, stroke: { width: 2 }, draw: 0, animate: [{ property: "drawProgress", from: 0, to: 1, duration: 1 }] })),
  "bad-draw-range": one(c, c.path({ d: "M0 0 L10 10", width: 10, height: 10, stroke: { width: 2 }, draw: 1.5 })),
  "bad-draw-no-stroke": one(c, c.path({ d: "M0 0 L10 10 L0 10 Z", width: 10, height: 10, fill: "#fff", draw: 0 })),
  "bad-draw-on-rect": one(c, c.rect(box({ animate: [{ property: "drawProgress", from: 0, to: 1, duration: 1 }] }))),
  "ok-value-function": one(c, c.rect(box({ animate: [{ property: "rotation", value: (t) => t * 90, duration: 1, every: 0.25 }] }))),
  "bad-value-function-nan": one(c, c.rect(box({ animate: [{ property: "rotation", value: (t) => Math.sqrt(t - 0.5), duration: 1 }] }))),
  "bad-value-function-easing": one(c, c.rect(box({ animate: [{ property: "rotation", value: (t) => t, duration: 1, easing: "linear" }] }))),
  "ok-fallback": one(c, c.text("Hi", { typography: { fontAssetId: a.font.id, fallback: [a.font.id] } })),
  "bad-fallback-id": one(c, c.text("Hi", { typography: { fontAssetId: a.font.id, fallback: ["nope"] } })),
  "bad-fallback-not-font": one(c, c.text("Hi", { typography: { fontAssetId: a.font.id, fallback: [a.picture.id] } })),
  "bad-fallback-list": one(c, c.text("Hi", { typography: { fontAssetId: a.font.id, fallback: a.font.id } })),
  "bad-typography-field": one(c, c.text("Hi", { typography: { fontAssetId: a.font.id, weight: 700 } })),
  "bad-typography-bend": one(c, c.text("Hi", { typography: { fontAssetId: a.font.id, bend: { amplitude: 1, wavelength: 0, phase: 0, stretch: 1 } } })),
  "bad-typography-not-font": one(c, c.text("Hi", { typography: { fontAssetId: a.picture.id } })),
  "bad-text-motion-by": one(c, c.text("Hi", { typography: { fontAssetId: a.font.id }, motion: { by: "letter" } })),
  "bad-text-motion-long": one(c, c.text("Hi", { typography: { fontAssetId: a.font.id }, motion: { by: "word", at: 0.5, duration: 0.8 } })),
  "bad-text-motion-both": one(c, c.text("Hi", { typography: { fontAssetId: a.font.id }, motion: { by: "word" }, animate: [{ property: "textProgress", from: 0, to: 1, duration: 1 }] })),
  "bad-motion-on-rect": one(c, c.rect(box({ motion: { by: "word" } }))),
  "bad-text-motion-enter": one(c, c.text("Hi", { typography: { fontAssetId: a.font.id }, motion: { enter: { from: { y: 240 }, duration: 0.26, easing: { kind: "overshoot" } } } })),
  "bad-text-motion-easing": one(c, c.text("Hi", { typography: { fontAssetId: a.font.id }, motion: { by: "word", easing: { kind: "overshoot" } } })),
  "bad-shaped-without-font": one(c, c.text("Hi", { animate: [{ property: "bendPhase", from: 0, to: 1, duration: 1 }] })),
  "bad-path-arc": one(c, c.path({ d: "M0 0 A 5 5 0 0 1 10 10", width: 10, height: 10, fill: "#fff" })),
  "bad-path-empty": one(c, c.path({ d: "M0 0 L10 10", width: 10, height: 10 })),
  "ok-path-morph-any": one(c, c.path({ d: "M0 0 L10 10", morphTo: "M0 0 L10 10 L5 5", width: 10, height: 10, fill: "#fff" })),
  "ok-look": one(c, c.rect({ width: 10, height: 10, fill: "#fff", effects: [{ kind: "halftone", params: { cell: 6, color: "#ff47b0" } }, { kind: "grain" }] })),
  "bad-look-field": one(c, c.rect({ width: 10, height: 10, fill: "#fff", effects: [{ kind: "grain", params: { amout: 0.2 } }] })),
  "bad-look-colour": one(c, c.rect({ width: 10, height: 10, fill: "#fff", effects: [{ kind: "glow", params: { color: "pink" } }] })),
  "bad-look-number": one(c, c.rect({ width: 10, height: 10, fill: "#fff", effects: [{ kind: "bloom", params: { radius: "wide" } }] })),
  "bad-path-cap": one(c, c.path({ d: "M0 0 L10 10", width: 10, height: 10, stroke: { width: 2, cap: "square" } })),
  "bad-path-dash": one(c, c.path({ d: "M0 0 L10 10", width: 10, height: 10, stroke: { width: 2 }, dash: [4, -1] })),
  "bad-media-fit": one(c, c.media({ file: a.picture, x: 0, y: 0, width: 100, fit: "stretch" })),
  "bad-media-height": one(c, c.media({ file: a.picture, x: 0, y: 0, width: 100, fit: "cover" })),
  "bad-media-font": one(c, c.media({ file: a.font, x: 0, y: 0, width: 100 })),
  "bad-group-box": one(c, c.group({ x: 10 }, [c.rect(box())])),
  "bad-group-origin": one(c, c.group({ origin: "center" }, [c.rect(box())])),
  "bad-group-empty": one(c, c.group({}, [])),
  "bad-group-transition": one(c, c.group({}, [c.rect(box({ transition: { duration: 0.2 } }))])),
  "bad-sequence-duration": bare([c.sequence({}, [c.rect(box()), c.rect(box({ duration: 0.2 }))])]),
  "bad-sequence-long": bare([c.sequence({}, [c.rect(box({ duration: 0.7 })), c.rect(box({ duration: 0.7 }))])]),
  "bad-transition-last": bare([c.sequence({}, [c.rect(box({ duration: 0.5 })), c.rect(box({ duration: 0.5, transition: { duration: 0.2 } }))])]),
  "bad-transition-preset": bare([c.sequence({}, [c.rect(box({ duration: 0.5, transition: { preset: "wipe", duration: 0.2 } })), c.rect(box({ duration: 0.5 }))])]),
  "bad-transition-long": bare([c.sequence({}, [c.rect(box({ duration: 0.1, transition: { duration: 0.6 } })), c.rect(box({ duration: 0.9 }))])]),
  "bad-depth": bare([c.rect(box()), c.rect(box()), c.rect(box()), c.rect(box()), c.rect(box()), c.rect(box()), c.rect(box()), c.rect(box()), c.rect(box())].reduce((inner) => [c.group({}, inner)], [c.rect(box())])),
  // ---- parts
  "bad-shadow-field": one(c, c.rect(box({ shadow: { spread: 2 } }))),
  "bad-shadow-blur": one(c, c.rect(box({ shadow: { blur: -1 } }))),
  "bad-effect-kind": one(c, c.rect(box({ effects: [{ params: {} }] }))),
  "bad-effect-field": one(c, c.rect(box({ effects: [{ kind: "blur", px: 2 }] }))),
  "bad-blend": one(c, c.rect(box({ blendMode: "add" }))),
  "bad-motion-blur": one(c, c.rect(box({ motionBlur: { samples: 40 } }))),
  "bad-motion-blur-shutter": one(c, c.rect(box({ motionBlur: { shutter: 2 } }))),
  "bad-mask-shape": one(c, c.rect(box({ mask: { shape: "star", width: 10, height: 10 } }))),
  "bad-mask-no-height": one(c, c.rect(box({ mask: { width: 10 } }))),
  "bad-mask-path-width": one(c, c.rect(box({ mask: { d: "M0 0 L10 10 Z", width: 10 } }))),
  "bad-mask-path-resize": one(c, c.rect(box({ mask: { d: "M0 0 L10 10 Z" }, animate: [{ property: "maskWidth", from: 1, to: 9, duration: 1 }] }))),
  "bad-matte-missing": bare([c.rect(box({ matte: "nobody" }))]),
  "bad-matte-self": bare([c.rect(box({ name: "me", matte: "me" }))]),
  "bad-matte-twice": bare([c.rect(box({ name: "a" })), c.rect(box({ name: "a" })), c.rect(box({ matte: "a" }))]),
  "bad-adjustment-none": bare([c.adjustment({})]),
  "bad-adjustment-half": bare([c.adjustment({ width: 10, effects: [{ kind: "blur" }] })]),
  "bad-adjustment-field": bare([c.adjustment({ fill: "#fff", effects: [{ kind: "blur" }] })]),
  // ---- animations
  "bad-anim-easing": anim(c, [{ property: "opacity", from: 0, to: 1, duration: 1, easing: "swing" }]),
  "bad-anim-easing-object": anim(c, [{ property: "opacity", from: 0, to: 1, duration: 1, easing: { kind: "linear" } }]),
  "bad-anim-bezier": anim(c, [{ property: "opacity", from: 0, to: 1, duration: 1, easing: [1.5, 0, 0.2, 1] }]),
  "bad-anim-kind": anim(c, [{ property: "opacity", from: "#fff", to: "#000", duration: 1 }]),
  "bad-anim-mixed": anim(c, [{ property: "color", from: "#fff", to: 1, duration: 1 }]),
  "bad-anim-both-forms": anim(c, [{ property: "opacity", from: 0, to: 1, keyframes: [{ at: 0, value: 0 }, { at: 1, value: 1 }] }]),
  "bad-anim-repeat-pair": anim(c, [{ property: "opacity", from: 0, to: 1, duration: 0.5, repeat: 2 }]),
  "bad-chain-order": anim(c, [{ property: "opacity", keyframes: [{ at: 0.5, value: 0 }, { at: 0.2, value: 1 }] }]),
  "bad-chain-one": anim(c, [{ property: "opacity", keyframes: [{ at: 0, value: 0 }] }]),
  "bad-chain-repeat-open": anim(c, [{ property: "opacity", repeat: 2, keyframes: [{ at: 0, value: 0 }, { at: 0.2, value: 1 }] }]),
  "bad-chain-late": anim(c, [{ property: "opacity", keyframes: [{ at: 0, value: 0 }, { at: 1.4, value: 1 }] }]),
  "bad-effect-index": anim(c, [{ property: "effectParam", effectIndex: 0, effectParam: "px", from: 0, to: 1, duration: 1 }]),
  "bad-effect-stray": anim(c, [{ property: "opacity", effectIndex: 0, from: 0, to: 1, duration: 1 }]),
  "bad-effect-missing": anim(c, [{ property: "effectParam", from: 0, to: 1, duration: 1 }]),
  "bad-frame-anim": one(c, c.frame({ width: 100, height: 100, layout: "none", animate: [{ property: "color", from: "#fff", to: "#000", duration: 1 }] })),
  "bad-frame-gap-anim": one(c, c.frame({ width: 100, height: 100, layout: "none", animate: [{ property: "gap", from: 0, to: 9, duration: 1 }] })),
  "bad-reveal-anim": one(c, c.frame({ width: 100, height: 100, layout: "none", animate: [{ property: "revealProgress", from: 0, to: 1, duration: 1 }] })),
  // ---- frames
  "bad-frame-field": one(c, c.frame({ width: 100, height: 100, layout: "none", fill: "#fff" })),
  "bad-frame-layout": one(c, c.frame({ width: 100, height: 100, layout: "stack" })),
  "bad-frame-gap": one(c, c.frame({ width: 100, height: 100, layout: "none", gap: 4 })),
  "bad-frame-columns": one(c, c.frame({ width: 100, height: 100, layout: "row", columns: 2 })),
  "bad-frame-padding": one(c, c.frame({ width: 100, height: 100, padding: { inline: 4 } })),
  "bad-frame-origin": one(c, c.frame({ width: 100, height: 100, layout: "none", origin: "middle" })),
  "bad-frame-child": one(c, c.frame({ width: 100, height: 100, layout: "none" }, [c.rect(box({ at: 0.6, duration: 0.6 }))])),
  "bad-frame-reveal": one(c, c.frame({ width: 100, height: 100, layout: "none", reveal: { from: "corner" } })),
  "bad-frame-width": one(c, c.frame({ width: -4, height: 100, layout: "none" })),
  // ---- a frame's choreography
  "bad-motion-empty": motion(c, {}),
  "bad-motion-field": motion(c, { enter: { from: { x: 4 }, duration: 0.2, delay: 1 } }),
  "bad-motion-pose": motion(c, { enter: { from: "nowhere", duration: 0.2 } }),
  "bad-motion-pose-field": motion(c, { enter: { from: { blur: 4 }, duration: 0.2 } }),
  "bad-motion-cue": motion(c, { timeline: { at: { cue: "hit" }, duration: 0.2, from: { x: 4 } } }),
  "bad-motion-target": motion(c, { timeline: { target: "a", duration: 0.2, from: { x: 4 } } }),
  "bad-motion-target-kind": motion(c, { timeline: { target: "a", duration: 0.2, from: { x: 4 } } }, [c.rect(box({ name: "a" }))]),
  "bad-motion-long": motion(c, { enter: { from: { x: 4 }, duration: 2 } }),
  "bad-motion-overlap": motion(c, { timeline: { parallel: [{ from: { x: 4 }, duration: 0.4 }, { from: { x: 8 }, duration: 0.4, at: 0.2 }] } }),
  "bad-motion-jump": motion(c, { timeline: { sequence: [{ to: { x: 40 }, duration: 0.2 }, { from: { x: 0 }, to: { x: 9 }, duration: 0.2 }] } }),
  "bad-motion-scales": motion(c, { timeline: { parallel: [{ from: { scale: 0 }, duration: 0.4 }, { from: { scaleX: 0 }, duration: 0.4 }] } }),
  "bad-motion-modes": motion(c, { timeline: { sequence: [], parallel: [] } }),
  "bad-motion-easing-kind": motion(c, { enter: { from: { x: 4 }, duration: 0.2, easing: { kind: "elastic" } } }),
  "bad-motion-with-animate": one(c, c.frame({ width: 100, height: 100, layout: "none", animate: [{ property: "offsetX", from: 0, to: 4, duration: 1 }], motion: { enter: { from: { x: 4 }, duration: 0.2 } } })),
  "bad-counter-layout": motion(c, { timeline: { duration: 0.5, targets: [{ target: "n", counter: { from: 0, to: 9 } }] } }, [c.frame({ name: "n", width: 100, height: 40 }, [])]),
  // ---- the camera
  "bad-camera-no-z": bare([c.rect(box())], { camera: { keyframes: [{ at: 0 }, { at: 1, x: 9 }] } }),
  "bad-z-no-camera": bare([c.rect(box({ z: 2 }))]),
  "bad-camera-one-key": bare([c.rect(box({ z: 2 }))], { camera: { keyframes: [{ at: 0 }] } }),
  "bad-camera-easing": bare([c.rect(box({ z: 2 }))], { camera: { keyframes: [{ at: 0 }, { at: 1, easing: "bounce" }] } }),
  "bad-camera-through": bare([c.rect(box({ z: 2 }))], { camera: { focal: 100, keyframes: [{ at: 0 }, { at: 1, dolly: 400 }] } }),
  "bad-camera-behind": bare([c.rect(box({ z: -900 }))], { camera: { focal: 100, keyframes: [{ at: 0 }, { at: 1, x: 4 }] } }),
});

export default async (c) => {
  const names = Object.keys(CASES(c, { font: {}, picture: {}, clip: {} }));
  for (const name of names) {
    let said;
    try {
      let made = null;
      const ctx = { ...c, project: async (options = {}) => (made = await c.project({ size: "640x360", fps: 30, ...options, dir: path.join(OUT, name) })) };
      const needs = !name.startsWith("bad-project") && name !== "bad-icon";
      const p = needs ? await ctx.project() : null;
      const assets = p ? { font: await p.add(FONT), picture: await p.add(path.join(ASSETS, "picture.png")), clip: await p.add(path.join(ASSETS, "clip.mp4")) } : { font: {}, picture: {}, clip: {} };
      await CASES(ctx, assets)[name](p);
      said = { doc: made ? await made.read() : null };
    } catch (error) {
      said = { error: error instanceof Error ? error.message : String(error) };
    }
    console.log(`CASE ${name} ${JSON.stringify(said)}`);
  }
};
