// bench {"times": [0.2, 0.45, 0.5, 0.55, 0.95, 1.0, 1.05, 1.45, 1.5, 1.55, 1.95, 2.0, 2.05, 2.5, 2.55, 3.0, 3.05, 3.5, 3.55, 4.0, 4.05, 4.5, 4.55, 5.2]}
// Children laid end to end, each cutting into the next by one of the ten transitions.
export default async ({ project, frame, rect, sequence }) => {
  const p = await project({ size: "640x360", fps: 30, background: "#101020" });
  const PRESETS = ["fade", "blur", "grow", "shrink", "slide-left", "slide-right", "slide-up", "slide-down", "spin", "twist"];
  const INK = ["#e9177d", "#3a3cf2", "#f2ca41", "#3ac2f2", "#ffffff"];
  const shot = (i, transition) => frame({ width: 640, height: 360, layout: "none", background: INK[i % INK.length], duration: 0.5, ...(transition ? { transition } : {}) },
    [rect({ x: 40 + i * 50, y: 120, width: 120, height: 120, radius: 20 + i * 4, fill: "#101020" })]);
  p.compose(sequence({}, [...PRESETS.map((preset, i) => shot(i, { preset, duration: 0.2 })), shot(10)]), { at: 0, dur: 5.5, name: "cuts" });
};
