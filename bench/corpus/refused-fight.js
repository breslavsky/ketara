// bench {"refused": true}
// Two animations of one property that does not stack are refused, with the way out.
export default async ({ project, frame, rect, adjustment }) => {
  const p = await project({ size: "640x360", fps: 30, background: "#101020" });
  p.compose(frame({ width: 640, height: 360, layout: "none" }, [rect({ x: 40, y: 40, width: 100, height: 100, fill: "#e9177d", animate: [{ property: "positionX", from: 0, to: 100, duration: 0.5 }, { property: "positionX", from: 100, to: 0, at: 0.5, duration: 0.5 }] })]), { at: 0, dur: 1 });
};
