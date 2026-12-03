// bench {"times": [0, 0.2, 0.4, 0.6, 0.9, 1.2, 1.9]}
// A text that comes in by its letters, its words and its lines.
export default async ({ project, frame, text }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const t = (s, y, motion, more = {}) => text(s, { x: 60, y, width: 1160, height: 160, fontFamily: "Inter", fontSize: 64, color: "#ffffff",
    typography: { fontAssetId: font.id, axes: { wght: 700 } }, motion, ...more });
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    t("Letter by letter", 40, { by: "character", from: { opacity: 0, y: 40 }, at: 0.1, duration: 0.8, overlap: 0.6, easing: "house" }),
    t("Word after word after word", 200, { by: "word", from: { opacity: 0, x: -60, scale: 0.6 }, at: 0.1, duration: 1.0, overlap: 0.3, easing: "ease-out" }),
    t("Line one comes first\nthen line two\nand line three", 360, { by: "line", from: { opacity: 0, y: 60 }, at: 0.2, duration: 1.2, overlap: 0, easing: "linear" }, { height: 300, fontSize: 56, lineHeight: 1.3 }),
  ]), { at: 0, dur: 2, name: "motion" });
};
