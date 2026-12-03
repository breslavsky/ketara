// bench {"times": [0]}
// Auto layout: rows, columns, a grid, a wrapping row, hug and fill sizes, padding, gaps, alignment, clipping, nesting.
export default async ({ project, frame, rect, text, row, column }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const INK = ["#e9177d", "#3a3cf2", "#f2ca41", "#3ac2f2", "#ffffff"];
  const box = (w, h, i) => rect({ width: w, height: h, radius: 12, fill: INK[i % INK.length] });
  const label = (s, size = 36, color = "#ffffff") => text(s, { fontFamily: "Inter", fontSize: size, color, typography: { fontAssetId: font.id, axes: { wght: 600 } } });
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    frame({ x: 40, y: 40, width: 560, height: 200, layout: "row", gap: 20, padding: 20, align: "center", justify: "space-between", background: "#17142d", radius: 24 },
      [box(100, 100, 0), box(60, 160, 1), box(140, 60, 2)]),
    frame({ x: 640, y: 40, width: "hug", height: "hug", layout: "column", gap: 12, padding: { top: 30, right: 40, bottom: 30, left: 40 }, align: "end", background: "#ffffff", radius: 24 },
      [box(200, 40, 0), box(120, 40, 1), box(300, 40, 3)]),
    frame({ x: 40, y: 280, width: 400, height: 300, layout: "grid", columns: 3, gap: 16, rowGap: 24, padding: 20, background: "#17142d" },
      Array.from({ length: 7 }, (_, i) => box(100, 60, i))),
    frame({ x: 480, y: 280, width: 360, height: "hug", layout: "row", wrap: true, gap: 10, padding: 16, background: "#17142d" },
      [90, 140, 60, 200, 80, 120, 70, 160, 100].map((w, i) => box(w, 50, i))),
    frame({ x: 880, y: 280, width: 360, height: 300, layout: "column", gap: 10, padding: 16, background: "#ffffff", clip: true, radius: 40 }, [
      frame({ width: "fill", height: 80, layout: "row", justify: "center", align: "center", background: "#e9177d" }, [box(40, 40, 4)]),
      frame({ width: "fill", height: "fill", layout: "none", background: "#3a3cf2", clip: true }, [rect({ x: 200, y: 100, width: 300, height: 300, fill: "#f2ca41" })]),
    ]),
    frame({ x: 1040, y: 40, width: 200, height: 200, layout: "column", justify: "end", align: "center", gap: 8, background: "#17142d", radius: 100, clip: true },
      [box(60, 60, 2), box(240, 60, 0)]),
    column({ x: 40, y: 600, gap: 8, padding: 12, fill: "#17142d", radius: 16 }, [label("A measured column"), label("its second line", 24, "#f2ca41")]),
    row({ x: 480, y: 620, width: 700, gap: 20, justify: "space-between", align: "center" }, [label("left"), label("middle", 48), label("right")]),
  ]), { at: 0, dur: 1, name: "layout" });
};
