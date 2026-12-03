// bench {"times": [0, 0.3, 0.6, 0.9, 1.2, 1.45]}
// What shows of a node: a box, an ellipse and a path as masks, a feathered edge, an inverted one, a wipe by an
// animated mask, a sibling used as a stencil, a frame that clips, a frame revealed from each side.
export default async ({ project, frame, rect, group }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const fill = { kind: "linear", angle: 45, stops: [{ offset: 0, color: "#e9177d" }, { offset: 1, color: "#f2ca41" }] };
  const plate = (x, y, mask, more = {}) => rect({ x, y, width: 260, height: 180, fill, mask, ...more });
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    plate(40, 40, { x: 30, y: 30, width: 200, height: 120, radius: 30 }),
    plate(340, 40, { shape: "ellipse", x: 30, y: 10, width: 200, height: 160 }),
    plate(640, 40, { d: "M130 10 L250 170 L10 170 Z" }),
    plate(940, 40, { x: 40, y: 40, width: 180, height: 100, feather: 30 }),
    plate(40, 270, { shape: "ellipse", x: 60, y: 30, width: 140, height: 120, invert: true }),
    plate(340, 270, { x: 0, y: 0, width: 1, height: 180 }, { animate: [{ property: "maskWidth", from: 1, to: 260, at: 0.2, duration: 1, easing: "house" }] }),
    plate(640, 270, { x: 0, y: 0, width: 260, height: 180, radius: 90 }, { animate: [{ property: "maskX", from: -200, to: 200, duration: 1.4 }, { property: "maskHeight", from: 180, to: 60, duration: 1.4 }] }),
    group({ name: "stencil" }, [
      rect({ name: "hole", x: 960, y: 290, width: 220, height: 140, radius: 70, fill: "#ffffff", animate: [{ property: "offsetX", from: -40, to: 40, duration: 1.4 }] }),
      rect({ x: 940, y: 270, width: 260, height: 180, fill, matte: "hole" }),
    ]),
    frame({ x: 40, y: 500, width: 260, height: 180, layout: "none", clip: true, radius: 40, background: "#17142d" },
      [rect({ x: 100, y: 60, width: 300, height: 300, radius: 150, fill: "#3ac2f2", animate: [{ property: "offsetX", from: 0, to: -160, duration: 1.4 }] })]),
    ...["left", "top", "center"].map((from, i) => frame({ x: 340 + i * 300, y: 500, width: 260, height: 180, layout: "none", background: fill, radius: 24,
      reveal: { from, at: 0.1 + i * 0.2, duration: 0.7, easing: "ease-out" } })),
  ]), { at: 0, dur: 1.5, name: "masks" });
};
