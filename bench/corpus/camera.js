// bench {"times": [0, 0.4, 0.8, 1.2, 1.6, 1.95]}
// The 2.5D camera of a beat: nodes at different depths, the camera sliding and moving in.
export default async ({ project, rect }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const layer = (z, fill, y, n) => Array.from({ length: n }, (_, i) => rect({ x: 60 + i * (1160 / n), y, width: 800 / n, height: 160, radius: 20, fill, z }));
  p.compose([...layer(4, "#3a3cf2", 80, 3), ...layer(2, "#e9177d", 280, 4), ...layer(0, "#f2ca41", 480, 5)], { at: 0, dur: 2, name: "depth",
    camera: { focal: 800, keyframes: [{ at: 0, x: -200, y: 0, dolly: 0 }, { at: 1, x: 200, y: 40, dolly: 0, easing: "ease-in-out" }, { at: 2, x: 0, y: 0, dolly: 300, easing: "ease-in-out" }] } });
};
