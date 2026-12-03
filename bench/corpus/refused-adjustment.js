// bench {"refused": true}
// A shader on an adjustment layer is refused: it would grade nothing.
export default async ({ project, frame, rect, adjustment }) => {
  const p = await project({ size: "640x360", fps: 30, background: "#101020" });
  p.compose([rect({ x: 0, y: 0, width: 640, height: 360, fill: "#e9177d" }), adjustment({ effects: [{ kind: "shader", params: { glsl: "vec4 pixel(vec2 uv) { return texture(u_src, uv); }" } }] })], { at: 0, dur: 1 });
};
