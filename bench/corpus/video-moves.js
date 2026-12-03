// bench {"times": [0, 0.4, 0.8, 1.2, 1.6, 1.95]}
// Video that moves: a clip that slides and grows under a title, one that blurs in behind a mask with round
// corners, one played at double speed in a frame that clips it, and things painted under, between and over them.
// What a 10-bit render has to place by ffmpeg, not by the canvas.
export default async ({ project, frame, rect, media, text }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const clip = await p.add("assets/bench/clip.mp4"), font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    rect({ x: 0, y: 0, width: 1280, height: 720, fill: { kind: "linear", angle: 135, stops: [{ offset: 0, color: "#1b1b3a" }, { offset: 1, color: "#3a1b2f" }] } }),
    media({ file: clip, x: 60, y: 60, width: 640, height: 360, fit: "cover",
      animate: [{ property: "offsetX", from: -200, to: 80, duration: 2, easing: "house" }, { property: "scale", from: 0.6, to: 1.05, duration: 2, easing: "ease-in-out" }] }),
    media({ file: clip, x: 760, y: 80, width: 426, height: 240, fit: "cover", radius: 40, at: 0.3, duration: 1.7,
      animate: [{ property: "blur", from: 24, to: 0, duration: 1 }, { property: "opacity", from: 0, to: 1, duration: 0.6 }] }),
    frame({ x: 760, y: 400, width: 426, height: 240, layout: "none", clip: true, radius: 24 }, [
      media({ file: clip, x: -40, y: -20, width: 506, height: 280, fit: "cover", speed: 2 }),
    ]),
    rect({ x: 40, y: 600, width: 300, height: 80, radius: 16, fill: "#e9177d" }),
    text("Video that moves", { x: 60, y: 470, width: 640, fontSize: 64, color: "#ffffff", typography: { fontAssetId: font.id, axes: { wght: 800 } } }),
  ]), { at: 0, dur: 2, name: "video moves" });
};
