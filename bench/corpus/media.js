// bench {"times": [0, 0.5, 1.0, 1.5, 1.9]}
// Pictures and video: the four ways a picture meets its box, rounded corners, an SVG mark, a clip from its start
// and from the middle, the film's sound.
export default async ({ project, frame, media, rect }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const picture = await p.add("assets/bench/picture.png"), mark = await p.add("assets/bench/mark.svg"), clip = await p.add("assets/bench/clip.mp4");
  const under = (x, y, w, h) => rect({ x, y, width: w, height: h, fill: "#17142d" });
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    under(40, 40, 280, 280), media({ file: picture, x: 40, y: 40, width: 280, fit: "width" }),
    under(340, 40, 280, 280), media({ file: picture, x: 340, y: 40, width: 280, height: 280, fit: "contain" }),
    under(640, 40, 280, 280), media({ file: picture, x: 640, y: 40, width: 280, height: 280, fit: "cover", radius: 60 }),
    under(940, 40, 280, 280), media({ file: picture, x: 940, y: 40, width: 280, height: 280, fit: "fill" }),
    media({ file: mark, x: 40, y: 380, width: 280, height: 280, fit: "contain" }),
    media({ file: clip, x: 340, y: 380, width: 426, height: 240, fit: "cover", radius: 24 }),
    media({ file: clip, x: 800, y: 380, width: 426, height: 240, fit: "cover", trimStart: 1, at: 0.5, duration: 1, animate: [{ property: "opacity", from: 0, to: 1, duration: 0.5 }] }),
  ]), { at: 0, dur: 2, name: "media" });
  const sound = await p.add("assets/audio/mix.m4a");
  p.cut(sound, { at: 0, from: 1, dur: 2 });
};
