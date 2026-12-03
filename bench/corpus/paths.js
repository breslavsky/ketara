// bench {"times": [0, 0.5, 0.7, 1.2, 1.4]}
// Vector shapes: fills, strokes, caps, dashes, a gradient, a morph between two paths of one skeleton, icons.
export default async ({ project, frame, path, icon }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const square = "M20 20 L180 20 L180 180 L20 180 Z", diamond = "M100 0 L200 100 L100 200 L0 100 Z";
  const sunset = { kind: "linear", angle: 0, stops: [{ offset: 0, color: "#e9177d" }, { offset: 1, color: "#f2ca41" }] };
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    path({ x: 40, y: 40, width: 200, height: 200, d: square, fill: "#e9177d" }),
    path({ x: 300, y: 40, width: 200, height: 200, d: "M10 190 C 40 10, 160 10, 190 190", stroke: { width: 12, color: "#ffffff", cap: "round" } }),
    path({ x: 560, y: 40, width: 200, height: 200, d: "M10 100 Q 100 0 190 100 Q 100 200 10 100 Z", fill: sunset, stroke: { width: 4, color: "#ffffff" } }),
    path({ x: 820, y: 40, width: 200, height: 200, d: "M10 100 H190", stroke: { width: 10, color: "#f2ca41", cap: "butt" }, dash: [30, 14] }),
    path({ x: 1040, y: 40, width: 200, height: 200, d: "M20 20 V180 H180", stroke: { width: 16, color: "#3ac2f2", cap: "round" } }),
    path({ x: 40, y: 300, width: 200, height: 200, d: square, morphTo: diamond, fill: "#3a3cf2",
      animate: [{ property: "morphProgress", from: 0, to: 1, at: 0.2, duration: 1, easing: "ease-in-out" }] }),
    path({ x: 300, y: 300, width: 200, height: 200, d: diamond, fill: "#ffffff",
      animate: [{ property: "rotation", from: 0, to: 90, at: 0.2, duration: 1, easing: "house" }, { property: "color", from: "#ffffff", to: "#e9177d", at: 0.2, duration: 1 }] }),
    icon("download", { x: 560, y: 300, size: 200, color: "#ffffff" }),
    icon("circle-check", { x: 820, y: 320, size: 120, color: "#e9177d", strokeWidth: 3 }),
    icon("sparkles", { x: 1000, y: 300, size: 48 }),
  ]), { at: 0, dur: 1.5, name: "shapes" });
};
