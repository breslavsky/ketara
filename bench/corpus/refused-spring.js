// bench {"refused": true}
// A spring that has not come to rest by the end of its time is refused.
export default async ({ project, frame, rect, adjustment }) => {
  const p = await project({ size: "640x360", fps: 30, background: "#101020" });
  p.compose(frame({ width: 640, height: 360, layout: "none" }, [frame({ x: 40, y: 40, width: 200, height: 100, layout: "none", background: "#e9177d", motion: { enter: { from: { y: 60 }, duration: 0.4, easing: { kind: "spring", stiffness: 170, damping: 12 } } } })]), { at: 0, dur: 1 });
};
