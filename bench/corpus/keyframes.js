// bench {"times": [0, 0.1, 0.25, 0.4, 0.5, 0.65, 0.8, 1.0, 1.25, 1.5, 1.75, 1.95]}
// Keyframes: every animated property and every curve, a chain with its own curves, a held value, a loop.
export default async ({ project, frame, rect }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const EASINGS = ["house", "ease-out", "ease-in", "ease-in-out", "smooth", "linear", "hold", "bounce", [0.2, 0.9, 0.1, 1]];
  const dot = (i, animate, more = {}) => rect({ x: 40, y: 20 + i * 44, width: 36, height: 36, radius: 8, fill: "#e9177d", animate, ...more });
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    ...EASINGS.map((easing, i) => dot(i, [{ property: "offsetX", from: 0, to: 500, at: 0.1, duration: 0.8, easing }])),
    rect({ x: 700, y: 40, width: 100, height: 100, fill: "#3a3cf2", animate: [{ property: "offsetY", from: 0, to: 120, duration: 1 }] }),
    rect({ x: 840, y: 40, width: 100, height: 100, fill: "#f2ca41", animate: [{ property: "scale", from: 0.2, to: 1.3, duration: 1, easing: "bounce" }] }),
    rect({ x: 980, y: 40, width: 100, height: 100, fill: "#3ac2f2", animate: [{ property: "scaleX", from: 1, to: 2, duration: 1 }, { property: "scaleY", from: 1, to: 0.4, duration: 1 }] }),
    rect({ x: 1120, y: 40, width: 100, height: 100, fill: "#ffffff", animate: [{ property: "rotation", from: 0, to: 270, duration: 1.5, easing: "smooth" }] }),
    rect({ x: 700, y: 320, width: 100, height: 100, fill: "#ffffff", animate: [{ property: "opacity", from: 1, to: 0.1, at: 0.5, duration: 1, easing: "linear" }] }),
    rect({ x: 840, y: 320, width: 100, height: 100, fill: "#ffffff", animate: [{ property: "color", from: "#ffffff", to: "#e9177d", duration: 1.5, easing: "ease-in-out" }] }),
    rect({ x: 980, y: 320, width: 100, height: 100, fill: "#e9177d", animate: [{ property: "blur", from: 0, to: 24, duration: 1.5 }] }),
    rect({ x: 1120, y: 320, width: 40, height: 100, fill: "#f2ca41", animate: [{ property: "width", from: 40, to: 120, duration: 1 }] }),
    rect({ x: 40, y: 480, width: 80, height: 80, radius: 40, fill: "#3ac2f2", animate: [{ property: "offsetX", keyframes: [
      { at: 0, value: 0, easing: "ease-out" }, { at: 0.5, value: 400, easing: "hold" }, { at: 1.0, value: 800, easing: "ease-in" }, { at: 1.6, value: 200 }] }] }),
    rect({ x: 40, y: 600, width: 80, height: 80, fill: "#ffffff", animate: [{ property: "offsetX", repeat: 4, easing: "ease-in-out",
      keyframes: [{ at: 0, value: 0 }, { at: 0.25, value: 300 }, { at: 0.5, value: 0 }] }, { property: "rotation", from: 0, to: 360, duration: 2, easing: "linear" }] }),
    rect({ x: 700, y: 520, width: 200, height: 120, fill: "#3a3cf2", at: 0.5, duration: 1, animate: [{ property: "positionX", from: 700, to: 1000, duration: 1 }] }),
  ]), { at: 0, dur: 2, name: "keys" });
};
