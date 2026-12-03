// bench {"times": [0, 0.3, 0.6, 0.9, 1.2, 1.45]}
// The rarer animated properties: corners, strokes, sizes, skew, the stops of a gradient, the gaps and padding of
// a layout, a reveal.
export default async ({ project, frame, rect }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const key = (property, from, to, more = {}) => ({ property, from, to, duration: 1.2, easing: "ease-in-out", ...more });
  const fill = { kind: "linear", angle: 0, stops: [{ offset: 0, color: "#e9177d" }, { offset: 0.5, color: "#f2ca41" }, { offset: 1, color: "#3a3cf2" }] };
  const box = (i) => rect({ width: 60, height: 60, radius: 10, fill: ["#e9177d", "#f2ca41", "#3ac2f2"][i % 3] });
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    rect({ x: 40, y: 40, width: 200, height: 140, fill: "#e9177d", animate: [key("radius", 0, 70)] }),
    rect({ x: 280, y: 40, width: 200, height: 140, radius: 20, fill: "#3a3cf2", animate: [key("radiusTL", 20, 100), key("radiusBR", 20, 0)] }),
    rect({ x: 520, y: 40, width: 200, height: 140, radius: 20, color: "#17142d", strokeColor: "#ffffff", strokeWidth: 2, animate: [key("strokeWidth", 2, 20)] }),
    rect({ x: 760, y: 40, width: 200, height: 60, fill: "#f2ca41", animate: [key("height", 60, 180), key("width", 200, 120)] }),
    rect({ x: 1040, y: 40, width: 160, height: 140, fill: "#3ac2f2", animate: [key("skewX", 0, 30), key("skewY", 0, -10)] }),
    rect({ x: 40, y: 240, width: 560, height: 140, radius: 24, fill, animate: [key("gradientStopOffset", 0.5, 0.9, { gradientStopIndex: 1 }), key("gradientStopColor", "#f2ca41", "#ffffff", { gradientStopIndex: 1 })] }),
    rect({ x: 640, y: 240, width: 560, height: 140, radius: 24, fill, animate: [key("gradientStopOpacity", 1, 0, { gradientStopIndex: 2 })] }),
    frame({ x: 40, y: 440, width: "hug", height: "hug", layout: "row", gap: 10, padding: 10, background: "#17142d", radius: 20,
      animate: [key("gap", 10, 60), key("paddingLeft", 10, 80), key("paddingTop", 10, 40)] }, [box(0), box(1), box(2)]),
    frame({ x: 640, y: 440, width: 560, height: 220, layout: "none", background: "#ffffff", radius: 24, reveal: { from: "left", at: 0.2, duration: 0.8, easing: "house" } },
      [rect({ x: 30, y: 30, width: 500, height: 160, radius: 16, fill: "#e9177d" })]),
  ]), { at: 0, dur: 1.5, name: "rare" });
};
