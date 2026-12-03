// bench {"refused": true}
// Depth on frames is refused, every node named at once.
export default async ({ project, frame, rect, adjustment }) => {
  const p = await project({ size: "640x360", fps: 30, background: "#101020" });
  p.compose([frame({ width: 640, height: 360, layout: "none", z: 2 }), frame({ width: 640, height: 360, layout: "none", z: 0 })], { at: 0, dur: 1, camera: { keyframes: [{ at: 0, x: 0 }, { at: 1, x: 100 }] } });
};
