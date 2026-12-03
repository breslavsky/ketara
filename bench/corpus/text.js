// bench {"times": [0, 0.5, 1.0, 1.4]}
// Type: sizes, weights, italics, alignment, wrapping, hard breaks, spacing, an outline, a font file with its axes,
// a bent line and a line that draws itself.
export default async ({ project, frame, text }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const own = (wght) => ({ fontAssetId: font.id, axes: { wght } });
  const t = (s, o) => text(s, { fontFamily: "Inter", color: "#ffffff", typography: own(o.fontWeight || 400), ...o });
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    t("Light 300", { x: 40, y: 30, width: 400, height: 60, fontSize: 44, fontWeight: 300 }),
    t("Regular 400", { x: 40, y: 90, width: 400, height: 60, fontSize: 44, fontWeight: 400 }),
    t("Bold 700 italic", { x: 40, y: 150, width: 400, height: 60, fontSize: 44, fontWeight: 700, italic: true }),
    t("A paragraph that wraps inside its box, at the words, on three or more lines.", { x: 460, y: 30, width: 380, height: 200, fontSize: 32, lineHeight: 1.4 }),
    t("centred\nwith a hard break", { x: 860, y: 30, width: 380, height: 120, fontSize: 32, align: "center", color: "#f2ca41" }),
    t("to the right", { x: 860, y: 150, width: 380, height: 60, fontSize: 32, align: "right", color: "#3ac2f2" }),
    t("W I D E", { x: 40, y: 250, width: 600, height: 90, fontSize: 64, letterSpacing: 12, fontWeight: 800 }),
    t("tight letters", { x: 660, y: 250, width: 580, height: 90, fontSize: 64, letterSpacing: -4 }),
    t("Outline", { x: 40, y: 360, width: 500, height: 140, fontSize: 110, fontWeight: 800, color: "#101020", strokeColor: "#e9177d", strokeWidth: 4 }),
    t("Manrope 200", { x: 580, y: 360, width: 660, height: 70, fontSize: 52, typography: own(200) }),
    t("Manrope 800", { x: 580, y: 430, width: 660, height: 70, fontSize: 52, typography: own(800) }),
    t("a line on a wave", { x: 40, y: 530, width: 600, height: 120, fontSize: 60, typography: { ...own(600), bend: { amplitude: 14, wavelength: 300, phase: 0, stretch: 1 } },
      animate: [{ property: "bendPhase", from: 0, to: 3.14, duration: 1.5, easing: "linear" }] }),
    t("thin to heavy", { x: 40, y: 660, width: 600, height: 50, fontSize: 36, animate: [{ property: "fontWeight", from: 200, to: 800, duration: 1.4 }] }),
    t("Drawn", { x: 700, y: 520, width: 540, height: 150, fontSize: 120, color: "#101020", strokeColor: "#ffffff", strokeWidth: 3, typography: { ...own(800), drawProgress: 0 },
      animate: [{ property: "textDrawProgress", from: 0, to: 1, at: 0.2, duration: 1, easing: "ease-in-out" }] }),
  ]), { at: 0, dur: 1.5, name: "type" });
};
