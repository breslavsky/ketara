// bench {"refused": true}
// An overshoot that would carry opacity past 1 is refused.
export default async ({ project, frame, rect, adjustment }) => {
  const p = await project({ size: "640x360", fps: 30, background: "#101020" });
  p.compose(frame({ width: 640, height: 360, layout: "none" }, [frame({ x: 40, y: 40, width: 200, height: 100, layout: "none", background: "#e9177d", motion: { enter: { from: { opacity: 0 }, duration: 0.4, easing: { kind: "overshoot" } } } })]), { at: 0, dur: 1 });
};
