// bench {"times": [0, 0.5, 0.95]}
// The ready looks: grain, colour fringes, halftone print, a glitch, a tube screen, light leaks, bloom and a
// vignette on a picture; an LED matrix and a glow on frames that hold text; and a grade of the whole frame from an
// adjustment node (grain and a vignette over everything).
export default async ({ project, frame, media, text, adjustment }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const picture = await p.add("assets/bench/picture.png"), font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const looks = [["grain", { amount: 0.5, size: 2 }], ["aberration", { amount: 14 }], ["halftone", { cell: 8, tone: 1, color: "#ffffff" }], ["glitch", { amount: 0.8 }],
    ["crt", {}], ["light-leak", { intensity: 1 }], ["bloom", { threshold: 0.5, intensity: 1.2 }], ["vignette", { strength: 1 }]];
  const word = (s, x, size) => text(s, { x, y: 40, width: 560, fontSize: size, color: "#ffffff", typography: { fontAssetId: font.id, axes: { wght: 800 } } });
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    ...looks.map(([kind, params], i) => media({ file: picture, x: 30 + (i % 4) * 310, y: 30 + Math.floor(i / 4) * 230, width: 290, height: 200, fit: "cover", effects: [{ kind, params }] })),
    frame({ x: 30, y: 500, width: 600, height: 190, layout: "none", clip: true, effects: [{ kind: "dot-matrix", params: { cell: 7, color: "#7dff9c" } }] }, [word("LED MATRIX", 20, 84)]),
    frame({ x: 660, y: 500, width: 590, height: 190, layout: "none", clip: true, effects: [{ kind: "glow", params: { radius: 22, intensity: 1.4, color: "#e9177d" } }] }, [word("GLOW", 150, 96)]),
  ]), { at: 0, dur: 1, name: "looks" });
  p.compose(adjustment({ effects: [{ kind: "grain", params: { amount: 0.12 } }, { kind: "vignette", params: { strength: 0.5 } }] }), { at: 0, dur: 1, name: "grade" });
};
