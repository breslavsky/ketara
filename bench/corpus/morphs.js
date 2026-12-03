// bench {"times": [0, 0.4, 0.8, 1.2, 1.6, 1.95]}
// One path turning into another whose commands are not the same: a star into a circle, a circle into a ring (the
// hole grows from a point), a ring into a star, a tick into a cross (a line drawn by a stroke stays a line and
// the second line grows), one icon into another.
export default async ({ project, frame, path, icon }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const star = "M100 0 L129 62 L198 71 L148 119 L160 188 L100 155 L40 188 L52 119 L2 71 L71 62 Z";
  const circle = "M100 0 C155 0 200 45 200 100 C200 155 155 200 100 200 C45 200 0 155 0 100 C0 45 45 0 100 0 Z";
  const ring = `${circle} M100 50 C72 50 50 72 50 100 C50 128 72 150 100 150 C128 150 150 128 150 100 C150 72 128 50 100 50 Z`;
  const turn = [{ property: "morphProgress", from: 0, to: 1, duration: 1.6, easing: "ease-in-out" }];
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    path({ d: star, morphTo: circle, x: 80, y: 80, width: 200, height: 200, fill: "#e9177d", animate: turn }),
    path({ d: circle, morphTo: ring, x: 380, y: 80, width: 200, height: 200, fill: "#f2ca41", animate: turn }),
    path({ d: ring, morphTo: star, x: 680, y: 80, width: 200, height: 200, fill: "#3ac2f2", animate: turn }),
    path({ d: "M20 110 L80 170 L180 40", morphTo: "M30 30 L170 170 M170 30 L30 170", x: 980, y: 80, width: 200, height: 200, fill: null,
      stroke: { color: "#ffffff", width: 16, cap: "round" }, animate: turn }),
    { ...icon("heart", { size: 200, color: "#e9177d", strokeWidth: 2 }), x: 80, y: 420, morphTo: icon("star", { size: 200 }).d, animate: turn },
    { ...icon("sun", { size: 200, color: "#f2ca41", strokeWidth: 2 }), x: 380, y: 420, morphTo: icon("moon", { size: 200 }).d, animate: turn },
  ]), { at: 0, dur: 2, name: "morphs" });
};
