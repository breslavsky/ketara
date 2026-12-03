// bench {"times": [0, 0.3, 0.6, 0.9, 1.2, 1.45]}
// Custom GLSL effects: one that reads the node's own pixels, an animated parameter, a picture as a texture, effects
// in a row, motion blur on a fast box.
export default async ({ project, frame, rect, media }) => {
  const p = await project({ size: "1280x720", fps: 30, background: "#101020" });
  const picture = await p.add("assets/bench/picture.png");
  const shader = (glsl, more = {}) => ({ kind: "shader", params: { glsl, ...more } });
  const TINT = "vec4 pixel(vec2 uv) { vec4 s = texture(u_src, uv); return vec4(s.rgb * vec3(uv.x, 1.0 - uv.y, 1.0) * s.a, s.a); }";
  const WAVE = "vec4 pixel(vec2 uv) { vec2 q = uv + vec2(sin(uv.y * 30.0 + u_time * 6.0), 0.0) * 0.02 * u_amount; return texture(u_src, q); }";
  const MIXED = "vec4 pixel(vec2 uv) { vec4 s = texture(u_src, uv); vec4 n = texture(u_noise, uv * 2.0); return vec4(mix(s.rgb, n.rgb, 0.6) * s.a, s.a); }";
  const INVERT = "vec4 pixel(vec2 uv) { vec4 s = texture(u_src, uv); return vec4((s.a - s.rgb), s.a); }";
  p.compose(frame({ width: 1280, height: 720, layout: "none" }, [
    rect({ x: 40, y: 40, width: 360, height: 240, radius: 24, fill: "#ffffff", effects: [shader(TINT)] }),
    media({ file: picture, x: 440, y: 40, width: 384, height: 240, fit: "cover", effects: [shader(WAVE, { amount: 0 })],
      animate: [{ property: "effectParam", effectIndex: 0, effectParam: "amount", from: 0, to: 3, duration: 1.4, easing: "ease-in-out" }] }),
    rect({ x: 864, y: 40, width: 376, height: 240, radius: 120, fill: "#e9177d", effects: [shader(MIXED, { textures: { noise: { assetId: picture.id, wrap: "repeat", filter: "nearest" } } })] }),
    rect({ x: 40, y: 330, width: 360, height: 160, fill: "#f2ca41", effects: [shader(TINT), shader(INVERT)] }),
    media({ file: picture, x: 440, y: 330, width: 384, height: 240, fit: "cover" }),
    rect({ x: 40, y: 580, width: 80, height: 80, radius: 16, fill: "#3ac2f2", motionBlur: { samples: 12, shutter: 0.9 },
      animate: [{ property: "offsetX", from: 0, to: 1100, at: 0.2, duration: 0.5, easing: "house" }] }),
    rect({ x: 40, y: 500, width: 80, height: 60, fill: "#ffffff", motionBlur: true, animate: [{ property: "rotation", from: 0, to: 720, duration: 1.4, easing: "linear" }] }),
  ]), { at: 0, dur: 1.5, name: "effects" });
};
