// bench {"times": [0, 0.5, 1, 1.45]}
// The ready shader effects and effects in a row: film grain and a luminance key on a picture, a filter before a
// shader and a shader before a filter, a shader on a frame with children, and a grain dialled to nothing.
export default async ({ project, frame, rect, media }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const picture = await p.add("assets/bench/picture.png");
  const SPLIT = "vec4 pixel(vec2 uv) { vec4 s = texture(u_src, uv); return uv.x < 0.5 ? s : vec4(s.bgr, s.a); }";
  const shader = { kind: "shader", params: { glsl: SPLIT } };
  const shot = (x, y, effects, more = {}) => media({ file: picture, x, y, width: 384, height: 240, fit: "cover", effects, ...more });
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    shot(40, 40, [{ kind: "film-grain", params: { grainAmount: 0.8, grainSize: 3, scratchIntensity: 0.9, vignetteStrength: 1, fadeToSepia: 0.7 } }]),
    shot(448, 40, [{ kind: "threshold-key", params: { threshold: 0.45, softness: 0.2, fillColor: "#3ac2f2" } }]),
    shot(856, 40, [{ kind: "threshold-key", params: { invertLuma: true, contrast: 2 } }], { radius: 40 }),
    shot(40, 320, [{ kind: "hue-rotate", params: { value: 120 } }, shader]),
    shot(448, 320, [shader, { kind: "layer-blur", params: { value: 6 } }, { kind: "drop-shadow", params: { offsetX: 12, offsetY: 12, blur: 8, color: "#000000" } }]),
    shot(856, 320, [{ kind: "film-grain", params: { grainAmount: 0, scratchIntensity: 0, vignetteStrength: 0, fadeToSepia: 0 } }]),
    frame({ x: 40, y: 600, width: 400, height: 90, layout: "none", background: "#e9177d", effects: [shader] }, [
      rect({ x: 20, y: 20, width: 160, height: 50, radius: 12, fill: "#ffffff" }),
      rect({ x: 220, y: 20, width: 160, height: 50, radius: 12, fill: "#f2ca41" }),
    ]),
  ]), { at: 0, dur: 1.5, name: "ready effects" });
};
