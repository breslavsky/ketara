// Ready looks: effects a film names by a word (`{ kind: "grain" }`) and a few numbers. Each is one fragment shader
// over the node's picture; on an adjustment node, over everything painted so far. They are for what a CSS filter
// cannot do: film grain, colour fringes, halftone print, a glitch, a tube screen, an LED matrix, light leaks,
// bloom, a glow, a vignette. The picture comes in with straight alpha and goes out multiplied by its alpha.
// The shaders follow ultrafast's built-in components of the same names (see ../SOURCE.json), written again as
// single passes in GLSL: a blur there is a node of a graph, here a ring of samples, and its simplex noise is a
// value noise of ours.
const float = (id, fallback, min, max) => ({ id, kind: "float", default: fallback, min, max, uniform: `u_${id}` });
const color = (id, fallback) => ({ id, kind: "color", default: fallback, uniform: `u_${id}` });

const HEAD = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_src;
uniform vec2 u_resolution;
uniform float u_time_ms;
#define TIME (u_time_ms / 1000.0)
#define POS (v_uv * u_resolution)
vec4 src(vec2 p) { return texture(u_src, clamp(p, vec2(0.5), u_resolution - 0.5) / u_resolution); }
// The picture about a point read from its smaller copy whose pixel is \`spread\` film pixels wide. Its colour is taken
// as it comes: a copy averages transparent pixels as black, so it is already multiplied by its alpha.
vec4 spread(vec2 p, float spread) {
  float lod = log2(max(spread * float(textureSize(u_src, 0).x) / u_resolution.x, 1.0));
  return textureLod(u_src, clamp(p, vec2(0.5), u_resolution - 0.5) / u_resolution, lod);
}
// How far apart 48 samples lie on a disc of this radius: each holds an equal share of its area.
float apart(float radius) { return radius * 1.6 * 0.2558; }
vec4 pre(vec4 c) { return vec4(c.rgb * c.a, c.a); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n = dot(i, vec3(1.0, 57.0, 113.0));
  float a = mix(mix(h2(vec2(n, 0.0)), h2(vec2(n + 1.0, 0.0)), f.x), mix(h2(vec2(n + 57.0, 0.0)), h2(vec2(n + 58.0, 0.0)), f.x), f.y);
  float b = mix(mix(h2(vec2(n + 113.0, 0.0)), h2(vec2(n + 114.0, 0.0)), f.x), mix(h2(vec2(n + 170.0, 0.0)), h2(vec2(n + 171.0, 0.0)), f.x), f.y);
  return mix(a, b, f.z) * 2.0 - 1.0;
}
// The picture about a point, softened: 48 samples on a spiral, weighted as a gaussian of this radius.
vec4 soft(vec2 p, float radius) {
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int i = 0; i < 48; i++) {
    float f = (float(i) + 0.5) / 48.0, a = float(i) * 2.39996323;
    float w = exp(-3.0 * f);
    sum += spread(p + vec2(cos(a), sin(a)) * sqrt(f) * radius * 1.6, apart(radius)) * w;
    total += w;
  }
  return sum / total;
}
`;

/** `kind` to `{ params, fragment }`: every parameter a uniform `u_<id>`, numbers kept inside their ranges. */
export const LOOKS = {
  grain: { params: [float("amount", 0.07, 0, 1), float("size", 1, 0.5, 8)], body: `
void main() {
  vec4 c = src(POS);
  vec2 p = floor(POS / u_size) + floor(TIME * 24.0) * vec2(37.0, 17.0);
  float n = (fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) + fract(sin(dot(p + 3.1, vec2(39.346, 11.135))) * 24634.6345)) * 0.5;
  vec3 over = mix(2.0 * c.rgb * n, 1.0 - 2.0 * (1.0 - c.rgb) * (1.0 - n), step(0.5, c.rgb));
  fragColor = pre(vec4(mix(c.rgb, over, u_amount), c.a));
}` },
  aberration: { params: [float("amount", 8, 0, 64)], body: `
void main() {
  vec2 dir = (POS - u_resolution * 0.5) / u_resolution.y;
  vec4 g = pre(src(POS));
  fragColor = vec4(pre(src(POS + dir * u_amount)).r, g.g, pre(src(POS - dir * u_amount)).b, max(g.a, max(src(POS + dir * u_amount).a, src(POS - dir * u_amount).a)));
}` },
  halftone: { params: [float("cell", 9, 3, 64), float("angle", 15, -180, 180), color("color", "#ff47b0"), float("tone", 0, 0, 1), float("seed", 1, 0, 1000)], body: `
void main() {
  float ang = u_angle * 0.01745329;
  mat2 R = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
  vec2 q = (R * POS) / u_cell, c = floor(q) + 0.5;
  vec4 s = src(transpose(R) * (c * u_cell));
  // Dots sized by how much of the cell the picture covers, or with tone by how dark it is (for footage).
  float d = clamp(u_tone > 0.5 ? (1.0 - dot(s.rgb, vec3(0.2126, 0.7152, 0.0722))) * s.a : s.a, 0.0, 1.0);
  float r = d < 0.785 ? sqrt(d / 3.14159) : 0.5 + (d - 0.785) * 1.1;      // true to area until the dots touch, then filling in
  float cov = clamp((r - length(q - c)) * u_cell + 0.5, 0.0, 1.0);
  cov *= 0.86 + 0.14 * vnoise(vec3(POS * 0.035, u_seed));                 // ink of a riso print is uneven
  fragColor = vec4(u_color.rgb * cov, cov) * u_color.a;
}` },
  glitch: { params: [float("amount", 0.5, 0, 1), float("roll", 0.35, 0, 4), float("tracking", 0.3, 0, 1)], body: `
void main() {
  float frame = floor(TIME * 30.0), amt = u_amount;
  // The frame torn into bands of random height, some slid sideways.
  float bandH = 6.0 + 90.0 * h2(vec2(floor(POS.y / 64.0), frame));
  float band = floor(POS.y / bandH);
  float shift = h2(vec2(band, frame + 1.0)) > 1.0 - 0.4 * amt ? (h2(vec2(band, frame + 7.0)) - 0.5) * 260.0 * amt : 0.0;
  vec2 p = POS + vec2(shift, 0.0);
  float split = (2.0 + 22.0 * amt) * (0.6 + 0.8 * h2(vec2(frame, 3.0)));
  vec4 g = pre(src(p)), left = pre(src(p + vec2(split, 0.0))), right = pre(src(p - vec2(split, 0.0)));
  vec4 c = vec4(left.r, g.g, right.b, max(g.a, max(left.a, right.a)));
  // Now and then a block of the picture freezes to one colour.
  vec2 blk = floor(POS / 24.0);
  if (h2(blk + frame * 0.37) > 1.0 - 0.05 * amt * amt) c.rgb = pre(src((blk + 0.5) * 24.0)).rgb * 1.3;
  // Scanlines, a band of bad tracking that rolls, and snow.
  c.rgb *= 0.86 + 0.14 * step(1.5, mod(POS.y, 3.0));
  float roll = fract(TIME * u_roll) * (u_resolution.y + 200.0) - 100.0;
  float trk = smoothstep(46.0, 0.0, abs(POS.y - roll)) * u_tracking;
  c.rgb = mix(c.rgb, vec3(h2(vec2(POS.x * 0.05, frame + POS.y))) * 0.6 * c.a, trk * 0.7);
  c.rgb += (h2(POS + frame * 13.0) - 0.5) * (0.04 + 0.12 * amt) * c.a;
  fragColor = vec4(clamp(c.rgb, 0.0, c.a), c.a);
}` },
  crt: { params: [float("phosphor", 0.9, 0, 2), float("curve", 1, 0, 2)], body: `
void main() {
  vec2 uv = v_uv * 2.0 - 1.0;
  uv *= 1.0 + vec2(0.045, 0.07) * u_curve * vec2(uv.y * uv.y, uv.x * uv.x);      // curved glass
  vec2 p = (uv * 0.5 + 0.5) * u_resolution, e = abs(uv);
  float inside = smoothstep(1.0, 0.985, max(e.x, e.y));
  vec4 c = pre(src(p));
  c.rgb += soft(p, 14.0).rgb * u_phosphor * 0.5;                                  // the phosphor's glow
  // The beam's rows and an aperture grille.
  float row = 0.62 + 0.38 * pow(abs(sin(POS.y * 3.14159 / 3.0)), 0.8), m = mod(floor(POS.x), 3.0);
  vec3 grille = m < 1.0 ? vec3(1.0, 0.72, 0.72) : (m < 2.0 ? vec3(0.72, 1.0, 0.72) : vec3(0.72, 0.72, 1.0));
  float flick = 0.97 + 0.03 * sin(TIME * 115.0) + 0.02 * sin(TIME * 7.0), vig = 1.0 - 0.175 * dot(uv, uv);
  c.rgb *= grille * row * flick * vig;
  c.rgb += 0.012 * vec3(0.7, 1.0, 0.8) * (1.0 - smoothstep(0.0, 1.2, length(uv - vec2(-0.4, -0.5))));      // a sheen on the glass
  fragColor = vec4(c.rgb * inside, 1.0) + vec4(vec3(0.004), 0.0) * (1.0 - inside);
}` },
  "dot-matrix": { params: [float("cell", 11, 3, 64), color("color", "#7dff9c")], body: `
void main() {
  vec2 c = (floor(POS / u_cell) + 0.5) * u_cell;
  float dot_ = smoothstep(0.42, 0.30, length(POS - c) / u_cell) * step(0.35, src(c).a);
  fragColor = vec4(u_color.rgb * dot_, dot_) * u_color.a;
}` },
  "light-leak": { params: [float("speed", 1, 0, 8), float("intensity", 0.6, 0, 2), color("color", "#ff732e")], body: `
void main() {
  float t = TIME * u_speed, a = 0.0;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec2 at = vec2(-0.15 + 0.5 * sin(t * (0.3 + 0.1 * fk) + fk * 2.0), 0.2 + 0.6 * cos(t * (0.23 + 0.07 * fk) + fk));
    a += exp(-pow(length((v_uv - at) * vec2(1.0, 1.6)) / (0.35 + 0.1 * fk), 2.0));
  }
  a = clamp(a + 0.35 * vnoise(vec3(v_uv * 1.3, t * 0.4)), 0.0, 1.0) * u_intensity;
  vec4 c = pre(src(POS));
  fragColor = vec4(min(c.rgb + u_color.rgb * a * c.a, vec3(c.a)), c.a);      // light is added where there is picture
}` },
  bloom: { params: [float("threshold", 0.75, 0, 1), float("radius", 32, 1, 200), float("intensity", 0.6, 0, 4)], body: `
vec4 hot(vec2 p) { vec4 c = pre(src(p)); return vec4(max(c.rgb - u_threshold * c.a, 0.0) / max(1.0 - u_threshold, 0.05), c.a); }
void main() {
  vec3 sum = vec3(0.0);
  float total = 0.0;
  // the light is cut at its threshold pixel by pixel, so no smaller copy holds it: each pixel turns its spiral of
  // samples by an angle of its own instead, and the picture's copies the samples would show melt into one halo
  float turn = h2(floor(POS)) * 6.2831853;
  for (int i = 0; i < 64; i++) {
    float f = (float(i) + 0.5) / 64.0, a = float(i) * 2.39996323 + turn, w = exp(-3.0 * f);
    sum += hot(POS + vec2(cos(a), sin(a)) * sqrt(f) * u_radius * 1.6).rgb * w;
    total += w;
  }
  vec4 c = pre(src(POS));
  float alpha = max(c.a, min(1.0, dot(sum / total, vec3(0.3333)) * u_intensity));
  fragColor = vec4(min(c.rgb + sum / total * u_intensity, vec3(alpha)), alpha);
}` },
  glow: { params: [float("radius", 16, 1, 200), float("intensity", 1, 0, 4), color("color", "#00000000")], body: `
void main() {
  vec4 c = pre(src(POS)), halo = soft(POS, u_radius);
  if (u_color.a > 0.0) halo = vec4(u_color.rgb * halo.a, halo.a);       // a colour of its own, else the picture's
  halo *= u_intensity;
  float alpha = clamp(c.a + halo.a * (1.0 - c.a), 0.0, 1.0);
  fragColor = vec4(min(c.rgb + halo.rgb * (1.0 - c.a * 0.5), vec3(alpha)), alpha);
}` },
  vignette: { params: [float("strength", 0.6, 0, 2), float("reach", 0.75, 0.1, 2), color("color", "#000000")], body: `
void main() {
  vec4 c = pre(src(POS));
  vec2 uv = v_uv - 0.5;
  float shade = clamp(smoothstep(u_reach * 0.35, u_reach, length(uv * vec2(1.0, u_resolution.y / u_resolution.x) * 1.4142)) * u_strength, 0.0, 1.0);
  fragColor = vec4(mix(c.rgb, u_color.rgb * c.a, shade * u_color.a), c.a);
}` },
};

for (const look of Object.values(LOOKS)) {
  look.fragment = `${HEAD}${look.params.map((p) => `uniform ${p.kind === "color" ? "vec4" : "float"} ${p.uniform};`).join("\n")}\n${look.body}\n`;
}
/** What a film may write for a look, for a refusal that names it. */
export const lookFields = (kind) => LOOKS[kind].params.map((p) => p.id);
