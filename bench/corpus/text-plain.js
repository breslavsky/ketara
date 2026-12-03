// bench {"times": [0, 0.3, 0.6, 0.9, 1.2, 1.45]}
// Text named by a font family alone, with no font file: drawn and measured by the canvas with the machine's own
// fonts. Alignment, wrapping, a stroke, spacing, a text uncovered letter by letter, a motion by word, a row.
export default async ({ project, frame, text, row, rect }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    text("Plain sans, left", { x: 40, y: 30, width: 560, fontFamily: "sans-serif", fontSize: 56, color: "#ffffff" }),
    text("Centred serif that wraps into more than one line of words", { x: 640, y: 30, width: 600, fontFamily: "serif", fontSize: 40, align: "center", color: "#f2ca41", lineHeight: 1.4 }),
    text("Mono right, spaced", { x: 40, y: 190, width: 560, fontFamily: "monospace", fontSize: 36, align: "right", letterSpacing: 4, color: "#3ac2f2", fontWeight: 700 }),
    text("Outlined", { x: 640, y: 200, width: 600, fontFamily: "sans-serif", fontSize: 90, color: "#e9177d", strokeColor: "#ffffff", strokeWidth: 3, italic: true }),
    text("Letters come one by one", { x: 40, y: 330, width: 1200, fontFamily: "sans-serif", fontSize: 44, color: "#ffffff",
      animate: [{ property: "textProgress", from: 0, to: 1, duration: 1.2, easing: "linear" }] }),
    text("Words rise each in its turn", { x: 40, y: 420, width: 1200, fontFamily: "sans-serif", fontSize: 44, color: "#ffffff",
      motion: { by: "word", from: { opacity: 0, y: 40, scale: 0.8 }, duration: 1.2, overlap: 0.5, easing: "house" } }),
  ]), { at: 0, dur: 1.5, name: "plain text" });
  p.compose(row({ x: 40, y: 560, width: 1200, gap: 24, align: "center" }, [
    rect({ width: 60, height: 60, radius: 30, fill: "#e9177d" }),
    text("a row measures it too", { fontFamily: "sans-serif", fontSize: 40, color: "#ffffff" }),
    rect({ width: 60, height: 60, radius: 12, fill: "#3ac2f2" }),
  ]), { at: 0, dur: 1.5, name: "row" });
};
