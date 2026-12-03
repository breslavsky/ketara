// bench {"refused": true}
// A mask with no width is refused.
export default async ({ project, frame, rect, adjustment }) => {
  const p = await project({ size: "640x360", fps: 30, background: "#101020" });
  p.compose(frame({ width: 640, height: 360, layout: "none" }, [rect({ x: 40, y: 40, width: 100, height: 100, fill: "#e9177d", mask: { x: 0, y: 0, width: 0, height: 100 } })]), { at: 0, dur: 1 });
};
