// An animation that ends after its node: the wrapper mends it with a note, and the film is built.
export default async ({ project, frame, rect, adjustment }) => {
  const p = await project({ size: "640x360", fps: 30, background: "#101020" });
  p.compose(frame({ width: 640, height: 360, layout: "none" }, [rect({ x: 40, y: 40, width: 100, height: 100, fill: "#e9177d", animate: [{ property: "opacity", from: 0, to: 1, at: 0.5, duration: 1 }] })]), { at: 0, dur: 1 });
};
