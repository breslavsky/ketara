// bench {"fonts": ["Anton", "Cairo"], "times": [0, 0.5]}
// A text whose font lacks some of its characters takes them from the fonts named after it (`fallback`): Latin in a
// display font with Cyrillic and Arabic from others, an Arabic line with a Latin name, a line that wraps as one
// text though two fonts set it, and such a text measured in a row.
export default async ({ project, frame, text, row, rect }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const anton = await p.add("assets/fonts/anton/anton-all-normal-400.woff2"), cairo = await p.add("assets/fonts/cairo/cairo-all-normal.woff2");
  const manrope = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const t = (s, y, typography, more = {}) => text(s, { x: 60, y, width: 1160, fontSize: 72, color: "#ffffff", typography, ...more });
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    t("ANTON и кириллица рядом", 30, { fontAssetId: anton.id, fallback: [manrope.id] }),
    t("Motion Fab مرحبا بالعالم", 150, { fontAssetId: anton.id, fallback: [cairo.id] }),
    t("مرحبا Motion Fab بالعالم", 270, { fontAssetId: cairo.id, fallback: [anton.id], direction: "rtl", script: "Arab" }, { align: "right" }),
    t("Wraps too: слово за словом переносится на новую строку как один текст", 390, { fontAssetId: anton.id, fallback: [manrope.id] }, { fontSize: 48, width: 700 }),
  ]), { at: 0, dur: 1, name: "fallback" });
  p.compose(row({ x: 60, y: 600, gap: 20, align: "center" }, [rect({ width: 40, height: 40, fill: "#e9177d" }),
    text("в ряду: тоже measured", { fontSize: 40, color: "#f2ca41", typography: { fontAssetId: anton.id, fallback: [manrope.id] }, motion: { by: "word", at: 0, duration: 0.8 } })]), { at: 0, dur: 1, name: "row" });
};
