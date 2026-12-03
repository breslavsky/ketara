// bench {"times": [0, 0.15, 0.3, 0.5, 0.7, 0.9, 1.1, 1.3, 1.6, 1.8, 1.95]}
// A frame's own choreography: named poses, an entrance, a settle and an exit, cues, a timeline that staggers its
// children, a counter, and the curves only a frame has (steps, overshoot, a spring).
export default async ({ project, frame, rect, text }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const card = (name, x, fill) => frame({ name, x, y: 20, width: 100, height: 100, layout: "none", background: fill, radius: 16 });
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    frame({ x: 60, y: 60, width: 300, height: 180, layout: "none", origin: "center", background: "#e9177d", radius: 24,
      motion: { poses: { low: { y: 90, scale: 0.7 }, big: { scale: 1.15 } },
        enter: { from: "low", duration: 0.4, easing: { kind: "overshoot" } },
        settle: { to: "big", duration: 0.7, easing: { kind: "spring" } },
        exit: { to: { opacity: 0, x: 120, rotation: 20 }, duration: 0.3, easing: "ease-in" } } },
      [rect({ x: 30, y: 30, width: 240, height: 40, radius: 20, fill: "#ffffff" })]),
    frame({ x: 440, y: 60, width: 300, height: 180, layout: "none", origin: "center", background: "#3a3cf2", radius: 24,
      motion: { enter: { from: { scaleX: 0, scaleY: 0.5 }, duration: 0.6, easing: { kind: "steps", count: 4 } },
        exit: { to: { y: -80, opacity: 0 }, duration: 0.4, anchor: "end", at: 0.2 } } }),
    frame({ x: 60, y: 320, width: 700, height: 140, layout: "none", background: "#17142d", radius: 24,
      motion: { cues: { hit: 0.5 }, timeline: { at: { cue: "hit" }, each: 0.12, stagger: [
        { target: "a", from: { y: 60, opacity: 0 }, duration: 0.35, easing: "house" },
        { target: "b", from: { y: 60, opacity: 0 }, duration: 0.35, easing: "house" },
        { target: "c", from: { y: 60, opacity: 0 }, duration: 0.35, easing: "house" },
        { target: "d", from: { scale: 0 }, duration: 0.35, easing: { kind: "overshoot", amount: 3 } }] } } },
      [card("a", 20, "#e9177d"), card("b", 140, "#f2ca41"), card("c", 260, "#3ac2f2"), card("d", 380, "#ffffff")]),
    frame({ x: 820, y: 60, width: 400, height: 400, layout: "none", background: "#ffffff", radius: 32,
      motion: { timeline: { sequence: [
        { target: "bar", from: { scaleX: 0.1 }, to: { scaleX: 1 }, duration: 0.5 },
        { parallel: [{ target: "bar", to: { y: 60 }, duration: 0.4 }, { target: "dot", from: { opacity: 0 }, duration: 0.4 }] },
      ], gap: 0.2 } } },
      [frame({ name: "bar", x: 40, y: 60, width: 320, height: 40, layout: "none", background: "#e9177d", radius: 20 }),
        frame({ name: "dot", x: 160, y: 240, width: 80, height: 80, layout: "none", background: "#101020", radius: 40 })]),
    frame({ x: 60, y: 520, width: 500, height: 160, layout: "none",
      motion: { timeline: { duration: 1.5, easing: "ease-out", targets: [{ target: "n", counter: { from: 0, to: 98, decimals: 1, suffix: "%" } }] } } },
      [frame({ name: "n", x: 0, y: 0, width: 500, height: 160, layout: "none" },
        [text("0.0%", { x: 0, y: 0, width: 500, height: 160, fontFamily: "Inter", fontSize: 120, color: "#ffffff", typography: { fontAssetId: font.id, axes: { wght: 800 } } })])]),
  ]), { at: 0, dur: 2, name: "choreography" });
};
