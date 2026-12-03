// bench {"times": [0]}
// Boxes: fills, gradients, corners, strokes, opacity, shadows and every blend mode.
export default async ({ project, frame, rect }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const linear = { kind: "linear", angle: 45, stops: [{ offset: 0, color: "#e9177d" }, { offset: 1, color: "#fe9117" }] };
  const radial = { kind: "radial", stops: [{ offset: 0, color: "#ffffff" }, { offset: 0.6, color: "#3a3cf2", opacity: 0.8 }, { offset: 1, color: "#101020", opacity: 0 }] };
  const modes = ["multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"];
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    rect({ x: 40, y: 40, width: 220, height: 140, fill: "#e9177d" }),
    rect({ x: 300, y: 40, width: 220, height: 140, radius: 40, fill: linear }),
    rect({ x: 560, y: 40, width: 220, height: 140, radius: 70, fill: radial }),
    rect({ x: 820, y: 40, width: 220, height: 140, radius: 24, color: "#17142d", strokeColor: "#ffffff", strokeWidth: 8 }),
    rect({ x: 1080, y: 40, width: 160, height: 140, fill: "#ffffff", opacity: 0.35 }),
    rect({ x: 40, y: 230, width: 300, height: 160, radius: 32, fill: "#ffffff", shadow: { x: 0, y: 24, blur: 48, color: "rgba(233, 23, 125, 0.6)" } }),
    rect({ x: 420, y: 230, width: 300, height: 160, radius: 32, fill: "#3a3cf2", shadow: { x: 20, y: 20, blur: 0, color: "#f2ca41" } }),
    rect({ x: 800, y: 230, width: 300, height: 160, fill: { kind: "linear", angle: 90, stops: [{ offset: 0, color: "#ffffff" }, { offset: 0.5, color: "#e9177d" }, { offset: 1, color: "#101020" }] } }),
    rect({ x: 0, y: 450, width: 1280, height: 230, fill: linear }),
    ...modes.map((blendMode, i) => rect({ x: 20 + i * 83, y: 470 + (i % 2) * 40, width: 70, height: 150, radius: 12, fill: "#3ac2f2", blendMode })),
  ]), { at: 0, dur: 1, name: "boxes" });
};
