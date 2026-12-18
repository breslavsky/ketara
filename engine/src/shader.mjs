// Effects that are GLSL: a film's own fragment shader (`shader`: the film writes `vec4 pixel(vec2 uv)` and every
// number among its parameters is a float uniform `u_<name>`, every texture a sampler), and two ready ones, film
// grain and a luminance key. A picture goes in as a texture with straight alpha, one triangle over the whole
// frame is drawn through the shader, and the pixels are read back, turned upright and un-premultiplied.
// WebGL2 for Node (webgl-node over native-gles, MIT; ANGLE on a Mac) is loaded when the first shader is drawn.
import { createRequire } from "node:module";

import { LOOKS } from "./looks.mjs";

const MAX_SIDE = 16384, MAX_PIXELS = 64 * 1024 * 1024, MAX_ENCODED = 128 * 1024 * 1024, MAX_TEXTURES = 8, MAX_PROGRAMS = 32;
export const SHADER_KINDS = new Set(["shader", "film-grain", "threshold-key", ...Object.keys(LOOKS)]);
/** The kinds that need nothing but the picture, so they can also grade a whole frame from an adjustment node. */
export const LOOK_KINDS = new Set(Object.keys(LOOKS));

function assertSize(label, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) throw new Error(`${label} needs positive integer dimensions, got ${width}x${height}`);
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) throw new Error(`${label} ${width}x${height} exceeds ${MAX_SIDE}px per side or ${MAX_PIXELS} total pixels`);
}

const VERTEX = `#version 300 es
precision highp float;
out vec2 v_uv;
void main() {
  // One oversized triangle: no buffers, no attributes, no vertex data to bind.
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;
const HEAD = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_src;
uniform vec2 u_resolution;
uniform float u_time_ms;
`;
/** A key by brightness: every pixel takes the fill colour or goes clear. */
const THRESHOLD_KEY = `${HEAD}
uniform float u_contrast;
uniform float u_threshold;
uniform float u_softness;
uniform float u_invertLuma;
uniform vec4 u_fillColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

void main() {
  vec4 src = texture(u_src, v_uv);
  if (src.a < 0.0001) {
    fragColor = vec4(0.0);
    return;
  }
  vec3 rgb = src.rgb;
  float luma = dot(rgb, LUMA);
  luma = clamp((luma - 0.5) * u_contrast + 0.5, 0.0, 1.0);
  float edge0 = u_threshold - u_softness * 0.5;
  float edge1 = u_threshold + u_softness * 0.5;
  float mask = edge1 > edge0 ? smoothstep(edge0, edge1, luma) : step(u_threshold, luma);
  if (u_invertLuma > 0.5) mask = 1.0 - mask;
  float outA = src.a * mask;
  vec3 fillStraight = u_fillColor.rgb * u_fillColor.a;
  fragColor = vec4(fillStraight * outA, outA);
}
`;
/** Film grain, scratches, hairs, sepia and a vignette. The grain is value noise on cells `grainSize` pixels wide,
 *  drawn anew every 1/24 s, so it crawls as film does; its mean is 0.5, so no amount leaves the picture alone. */
const FILM_GRAIN = `${HEAD}
uniform float u_grainAmount;
uniform float u_grainSize;
uniform float u_scratchIntensity;
uniform float u_vignetteStrength;
uniform float u_fadeToSepia;

float hashf(float n) { return fract(sin(n) * 43758.5453123); }
float scratchHash(float n) { return fract(sin(n * 127.3) * 43758.5453123); }

float grain(vec2 localUv, vec2 res, float timeMs, float size) {
  vec2 cell = floor(localUv * res / max(size, 0.5));
  float slot = floor(timeMs / (1000.0 / 24.0));
  float a = hashf(dot(cell, vec2(127.1, 311.7)) + slot * 13.77);
  float b = hashf(dot(cell + 1.0, vec2(269.5, 183.3)) + slot * 7.31);
  return clamp(a * 0.65 + b * 0.35, 0.0, 1.0);
}

float organicScratch(vec2 localUv, float frameSlot, float seed, float threshold,
                     float baseWidth, float wobbleAmp, float wobbleFreq) {
  float alive = step(threshold, scratchHash(frameSlot * 7.13 + seed));
  float xBase = scratchHash(frameSlot * 3.71 + seed + 10.0);
  float width = baseWidth + scratchHash(frameSlot * 2.31 + seed + 20.0) * baseWidth * 1.5;
  float wobble1 = scratchHash(frameSlot * 5.17 + seed + 30.0) * wobbleAmp;
  float wobble2 = scratchHash(frameSlot * 3.43 + seed + 35.0) * wobbleAmp * 0.5;
  float phase1 = scratchHash(frameSlot + seed + 1.0) * 6.28318;
  float phase2 = scratchHash(frameSlot + seed + 2.0) * 6.28318;
  float xPos = xBase
    + sin(localUv.y * wobbleFreq + phase1) * wobble1
    + sin(localUv.y * wobbleFreq * 2.3 + phase2) * wobble2;
  float mask = smoothstep(width, 0.0, abs(localUv.x - xPos));
  float bright = 0.4 + scratchHash(frameSlot * 1.91 + seed + 40.0) * 0.7;
  return mask * alive * bright;
}

float scratchSegment(vec2 localUv, float frameSlot, float seed, float yStart, float yEnd,
                     float threshold, float baseWidth, float wobbleAmp, float wobbleFreq) {
  float inRange = step(yStart, localUv.y) * step(localUv.y, yEnd);
  float alive = step(threshold, scratchHash(frameSlot * 4.67 + seed));
  float xBase = scratchHash(frameSlot * 2.19 + seed + 50.0);
  float width = baseWidth * (0.5 + scratchHash(frameSlot * 3.51 + seed + 60.0));
  float phase = scratchHash(frameSlot + seed + 5.0) * 6.28318;
  float xPos = xBase + sin(localUv.y * wobbleFreq + phase) * wobbleAmp;
  float mask = smoothstep(width, 0.0, abs(localUv.x - xPos));
  float bright = 0.3 + scratchHash(frameSlot * 2.83 + seed + 70.0) * 0.8;
  return mask * alive * bright * inRange;
}

void main() {
  vec2 localUv = v_uv;
  vec4 src = texture(u_src, localUv);
  float timeSec = u_time_ms / 1000.0;

  float grainVal = grain(localUv, u_resolution, u_time_ms, u_grainSize);
  float grainLift = (grainVal - 0.5) * u_grainAmount * 0.55;
  vec3 col = src.rgb + vec3(grainLift);

  vec3 sepiaCol = vec3(
    dot(src.rgb, vec3(0.393, 0.769, 0.189)),
    dot(src.rgb, vec3(0.349, 0.686, 0.168)),
    dot(src.rgb, vec3(0.272, 0.534, 0.131)));
  col = mix(col, sepiaCol, u_fadeToSepia);

  float frameSlot = floor(timeSec * 16.0);
  float slowSlot = floor(timeSec * 6.0);
  float scratchBlend = 0.0;
  scratchBlend += organicScratch(localUv, frameSlot, 0.0, 1.0 - u_scratchIntensity * 0.55, 0.0012, 0.009, 18.0);
  scratchBlend += organicScratch(localUv, frameSlot, 1.0, 1.0 - u_scratchIntensity * 0.35, 0.0008, 0.007, 24.0);
  scratchBlend += organicScratch(localUv, frameSlot, 2.0, 1.0 - u_scratchIntensity * 0.25, 0.0005, 0.005, 30.0);
  scratchBlend += organicScratch(localUv, frameSlot, 3.0, 1.0 - u_scratchIntensity * 0.45, 0.0006, 0.012, 14.0);
  scratchBlend += organicScratch(localUv, frameSlot, 4.0, 1.0 - u_scratchIntensity * 0.30, 0.0010, 0.006, 22.0);
  scratchBlend += scratchSegment(localUv, slowSlot, 10.0, 0.1, 0.55, 1.0 - u_scratchIntensity * 0.6, 0.0015, 0.013, 10.0);
  scratchBlend += scratchSegment(localUv, slowSlot, 11.0, 0.4, 0.9, 1.0 - u_scratchIntensity * 0.5, 0.0010, 0.010, 16.0);
  scratchBlend += scratchSegment(localUv, slowSlot, 12.0, 0.05, 0.7, 1.0 - u_scratchIntensity * 0.4, 0.0007, 0.008, 20.0);
  scratchBlend += scratchSegment(localUv, slowSlot, 13.0, 0.3, 0.75, 1.0 - u_scratchIntensity * 0.35, 0.0005, 0.006, 28.0);

  float hairSlot = floor(timeSec * 10.0);
  float h0Active = step(1.0 - u_scratchIntensity * 0.7, scratchHash(hairSlot * 8.11 + 20.0));
  float h0Width = 0.0003 + scratchHash(hairSlot * 2.09 + 23.0) * 0.0006;
  float h0Pos = scratchHash(hairSlot * 5.53 + 21.0) + localUv.y * (scratchHash(hairSlot * 3.17 + 22.0) - 0.5) * 0.04;
  scratchBlend += smoothstep(h0Width, 0.0, abs(localUv.x - h0Pos)) * h0Active
    * (0.6 + scratchHash(hairSlot + 24.0) * 0.5);

  float h1Active = step(1.0 - u_scratchIntensity * 0.5, scratchHash(hairSlot * 6.37 + 30.0));
  float h1Width = 0.0002 + scratchHash(hairSlot * 1.77 + 33.0) * 0.0004;
  float h1Pos = scratchHash(hairSlot * 4.71 + 31.0) + localUv.y * (scratchHash(hairSlot * 2.83 + 32.0) - 0.5) * 0.03;
  scratchBlend += smoothstep(h1Width, 0.0, abs(localUv.x - h1Pos)) * h1Active
    * (0.4 + scratchHash(hairSlot + 34.0) * 0.6);

  scratchBlend = clamp(scratchBlend * u_scratchIntensity, 0.0, 1.0);
  col = mix(col, vec3(0.92, 0.90, 0.82), scratchBlend);

  vec2 vigUv = localUv - vec2(0.5);
  float vigValue = 1.0 - clamp(dot(vigUv, vigUv) * 2.8 * u_vignetteStrength, 0.0, 1.0);
  col *= vigValue;

  col = clamp(col, vec3(0.0), vec3(1.0));
  fragColor = vec4(col * src.a, src.a);
}
`;
const float = (id, fallback, min, max) => ({ id, kind: "float", default: fallback, min, max, uniform: `u_${id}` });
const READY = {
  ...LOOKS,
  "threshold-key": { fragment: THRESHOLD_KEY, params: [float("contrast", 1.25, 0, 4), float("threshold", 0.5, 0, 1), float("softness", 0.12, 0, 1),
    { id: "invertLuma", kind: "boolean", default: false, uniform: "u_invertLuma" }, { id: "fillColor", kind: "color", default: "#FFE9B0FF", uniform: "u_fillColor" }] },
  "film-grain": { fragment: FILM_GRAIN, params: [float("grainAmount", 0.55, 0, 1), float("grainSize", 1.5, 0.5, 6), float("scratchIntensity", 0.7, 0, 1), float("vignetteStrength", 0.55, 0, 1.5),
    float("fadeToSepia", 0.45, 0, 1)] },
};

/** `#rgb`, `#rrggbb` or `#rrggbbaa` as straight RGBA from 0 to 1. */
function parseColor(value) {
  if (typeof value !== "string") return null;
  const hex = value.trim().replace(/^#/, "");
  const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") + "ff" : hex.length === 6 ? `${hex}ff` : hex.length === 8 ? hex : null;
  if (!full || !/^[0-9a-fA-F]{8}$/.test(full)) return null;
  return [0, 1, 2, 3].map((i) => Number.parseInt(full.slice(i * 2, i * 2 + 2), 16) / 255);
}
/** A ready effect's uniforms from its parameters: numbers kept inside their ranges. */
function readyUniforms(specs, params) {
  const floats = [], colors = [];
  for (const spec of specs) {
    const raw = params[spec.id];
    if (spec.kind === "color") colors.push([spec.uniform, parseColor(raw) ?? parseColor(spec.default) ?? [1, 1, 1, 1]]);
    else if (spec.kind === "boolean") floats.push([spec.uniform, (typeof raw === "boolean" ? raw : typeof raw === "number" ? raw > 0.5 : spec.default === true) ? 1 : 0]);
    else floats.push([spec.uniform, Math.min(spec.max, Math.max(spec.min, typeof raw === "number" && Number.isFinite(raw) ? raw : typeof raw === "boolean" ? Number(raw) : spec.default))]);
  }
  return { floats, colors };
}

const UNIFORM_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/, BUILTIN = new Set(["src", "time", "resolution", "u_src", "u_time", "u_resolution"]);
function uniformName(name, kind) {
  if (!UNIFORM_NAME.test(name) || /^(?:gl_|webgl_|_webgl_)/i.test(name) || name.includes("__")) throw new Error(`effect "shader": ${kind} "${name}" is not a legal GLSL identifier`);
  if (BUILTIN.has(name)) throw new Error(`effect "shader": ${kind} "${name}" is reserved by a builtin uniform`);
}
/** A film's shader taken apart: its source, its float uniforms, its textures. */
function customUniforms(params) {
  const glsl = params.glsl;
  if (typeof glsl !== "string" || glsl.trim() === "") throw new Error("effect \"shader\": params.glsl must be GLSL source defining `vec4 pixel(vec2 uv)`");
  if (!/vec4\s+pixel\s*\(/.test(glsl)) throw new Error("effect \"shader\": the GLSL must define `vec4 pixel(vec2 uv)` — the wrapper owns main()");
  const given = params.textures;
  if (given !== undefined && (!given || typeof given !== "object" || Array.isArray(given))) throw new Error("effect \"shader\": params.textures must be an object keyed by sampler name");
  const entries = Object.entries(given ?? {});
  if (entries.length > MAX_TEXTURES) throw new Error(`effect "shader": params.textures accepts at most ${MAX_TEXTURES} named textures`);
  const textures = entries.map(([name, raw]) => {
    uniformName(name, "texture");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`effect "shader": texture "${name}" must be an object with an assetId`);
    const extra = Object.keys(raw).find((key) => !["assetId", "wrap", "filter"].includes(key));
    if (extra) throw new Error(`effect "shader": texture "${name}" has unsupported field "${extra}"`);
    if (typeof raw.assetId !== "string" || raw.assetId.trim() === "" || /^(?:[A-Za-z][A-Za-z0-9+.-]*:|\/\/)/.test(raw.assetId.trim())) throw new Error(`effect "shader": texture "${name}" asset id must name a project asset, not a URL`);
    const wrap = raw.wrap ?? "clamp", filter = raw.filter ?? "linear";
    if (wrap !== "clamp" && wrap !== "repeat" && wrap !== "mirror") throw new Error(`effect "shader": texture "${name}" wrap must be "clamp", "repeat", or "mirror"`);
    if (filter !== "linear" && filter !== "nearest") throw new Error(`effect "shader": texture "${name}" filter must be "linear" or "nearest"`);
    return [name, { assetId: raw.assetId.trim(), wrap, filter }];
  });
  const names = new Set(textures.map(([name]) => name)), floats = [];
  for (const [key, value] of Object.entries(params)) {
    if (key === "glsl" || key === "textures") continue;
    uniformName(key, "param");
    if (names.has(key)) throw new Error(`effect "shader": float/sampler collision for uniform u_${key}`);
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`effect "shader": param "${key}" must be a finite number — every param becomes a float uniform u_${key}`);
    floats.push([`u_${key}`, value]);
  }
  return { glsl, floats, textures };
}
/** The fragment shader a film's `pixel` function is compiled in. */
const wrapped = (glsl, floats, textures) => `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform vec2 u_resolution;
uniform float u_time;
${[...textures.map(([name]) => `uniform sampler2D u_${name};`), ...floats.map(([name]) => `uniform float ${name};`)].join("\n")}
in vec2 v_uv;
out vec4 outColor;
${glsl}
void main() { outColor = pixel(v_uv); }
`;

function buildProgram(gl, fragment) {
  const compile = (type, source, label) => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error(`effect-shader: could not create the ${label} shader`);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) ?? "no log";
      gl.deleteShader(shader);
      throw new Error(`effect-shader: ${label} shader did not compile: ${log.trim()}`);
    }
    return shader;
  };
  const vertex = compile(gl.VERTEX_SHADER, VERTEX, "vertex");
  let fragmentShader = null;
  try {
    fragmentShader = compile(gl.FRAGMENT_SHADER, fragment, "fragment");
    const program = gl.createProgram();
    if (!program) throw new Error("effect-shader: could not create the program");
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) ?? "no log";
      gl.deleteProgram(program);
      throw new Error(`effect-shader: program did not link: ${log.trim()}`);
    }
    return program;
  } finally {
    if (fragmentShader) gl.deleteShader(fragmentShader);
    gl.deleteShader(vertex);
  }
}

/** GL's bytes (bottom row first, colour multiplied by alpha) as a picture's (top row first, straight colour). */
function upright(pixels, width, height) {
  const out = new Uint8ClampedArray(pixels.length), row = width * 4;
  for (let y = 0; y < height; y++) {
    const from = y * row, to = (height - y - 1) * row;
    for (let x = 0; x < row; x += 4) {
      const a = pixels[from + x + 3];
      out[to + x] = a === 0 ? 0 : Math.min(255, Math.round((pixels[from + x] * 255) / a));
      out[to + x + 1] = a === 0 ? 0 : Math.min(255, Math.round((pixels[from + x + 1] * 255) / a));
      out[to + x + 2] = a === 0 ? 0 : Math.min(255, Math.round((pixels[from + x + 2] * 255) / a));
      out[to + x + 3] = a;
    }
  }
  return out;
}

/** `library`: @napi-rs/canvas; `texture(assetId)`: a project's picture as `{ native, width, height, name }` for
 *  a sampler. Gives `apply(kind, frame, params, time)`, a frame through an effect, and `dispose()`. */
export function createShaders(library, texture) {
  let native = null, gl = null, width = 0, height = 0, source = null;
  const programs = new Map(), textures = new Map();

  const context = (w, h) => {
    assertSize("native shader canvas", w, h);
    if (!native) {
      const require = createRequire(import.meta.url);
      let createWebGL2Context;
      try {
        ({ createWebGL2Context } = require("webgl-node"));
      } catch (error) {
        throw new Error(`native shader renderer needs webgl-node@1.5.1 and native-gles@0.6.1 (npm ci in the engine's folder): ${error instanceof Error ? error.message : String(error)}`);
      }
      native = createWebGL2Context(w, h);
      gl = native.gl;
      [width, height] = [w, h];
    }
    if (native.makeCurrent() === false) throw new Error("native shader renderer could not activate its WebGL2 context");
    if (w !== width || h !== height) {
      native.resize(w, h);
      [width, height] = [w, h];
      native.makeCurrent();
    }
    source ??= gl.createTexture();
    return gl;
  };
  const programFor = (fragment) => {
    let compiled = programs.get(fragment);
    if (!compiled) {
      compiled = { program: buildProgram(gl, fragment), locations: new Map() };
      programs.set(fragment, compiled);
      while (programs.size > MAX_PROGRAMS) {
        const oldest = [...programs.keys()].find((key) => key !== fragment);
        gl.deleteProgram(programs.get(oldest).program);
        programs.delete(oldest);
      }
    }
    return compiled;
  };
  /** A picture of the project as a GL texture, kept by its file, wrap and filter. */
  const sampler = async (descriptor) => {
    const key = `${descriptor.assetId}\u0000${descriptor.wrap}\u0000${descriptor.filter}`;
    if (textures.has(key)) return textures.get(key);
    const picture = await texture(descriptor.assetId, Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)));
    native.makeCurrent();
    const made = gl.createTexture();
    if (!made) throw new Error(`effect "shader": could not create texture for asset "${descriptor.assetId}"`);
    const filter = descriptor.filter === "nearest" ? gl.NEAREST : gl.LINEAR, wrap = descriptor.wrap === "repeat" ? gl.REPEAT : descriptor.wrap === "mirror" ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture.native);
    textures.set(key, made);
    return made;
  };

  return {
    async apply(kind, frame, params, time) {
      const ready = READY[kind], custom = ready ? null : customUniforms(params);
      if (kind === "film-grain") {      // dialled to nothing, it is not drawn at all
        const { floats } = readyUniforms(ready.params, params), value = Object.fromEntries(floats);
        if (value.u_grainAmount === 0 && value.u_scratchIntensity === 0 && value.u_vignetteStrength === 0 && value.u_fadeToSepia === 0) return frame;
      }
      context(frame.width, frame.height);
      const compiled = programFor(ready ? ready.fragment : wrapped(custom.glsl, custom.floats, custom.textures));
      const bound = [];
      if (custom) for (const [name, descriptor] of custom.textures) bound.push([name, await sampler(descriptor)]);
      return this.run(ready, custom, compiled, bound, frame, params, time);
    },
    /** A ready effect at once, with no waiting: what a look on an adjustment node is painted by. */
    applyNow(kind, frame, params, time) {
      const ready = READY[kind];
      if (!ready) throw new Error(`effect "${kind}" cannot be applied without waiting for its textures`);
      context(frame.width, frame.height);
      return this.run(ready, null, programFor(ready.fragment), [], frame, params, time);
    },
    run(ready, custom, compiled, bound, frame, params, time) {
      native.makeCurrent();
      const location = (name) => {
        if (!compiled.locations.has(name)) compiled.locations.set(name, gl.getUniformLocation(compiled.program, name));
        return compiled.locations.get(name);
      };
      gl.useProgram(compiled.program);
      // The picture goes up as it is: straight alpha, top row first. The vertex shader already puts the bottom of
      // the framebuffer at v = 1, so nothing is flipped here.
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, source);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame.native);
      // with its smaller copies: a blur that reads the picture a few samples apart reads them from the copy whose
      // pixel is that far, so what lies between two samples is in them and no sample shows as a copy of the picture
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(location("u_src"), 0);
      // in the film's pixels: a picture painted at two pixels to the film's says half its size, so a shader's own
      // lengths (a grain's size, a bloom's radius) mean the same on it
      const density = frame.density ?? 1;
      gl.uniform2f(location("u_resolution"), frame.width / density, frame.height / density);
      if (ready) {
        const { floats, colors } = readyUniforms(ready.params, params);
        gl.uniform1f(location("u_time_ms"), time * 1e3);
        for (const [name, value] of floats) gl.uniform1f(location(name), value);
        for (const [name, rgba] of colors) gl.uniform4f(location(name), ...rgba);
      } else {
        gl.uniform1f(location("u_time"), time);
        for (const [name, value] of custom.floats) gl.uniform1f(location(name), value);
        bound.forEach(([name, made], index) => {
          gl.activeTexture(gl.TEXTURE0 + index + 1);
          gl.bindTexture(gl.TEXTURE_2D, made);
          gl.uniform1i(location(`u_${name}`), index + 1);
        });
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.viewport(0, 0, frame.width, frame.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const pixels = new Uint8Array(frame.width * frame.height * 4);
      gl.readPixels(0, 0, frame.width, frame.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const error = gl.getError();
      if (error !== 0) throw new Error(`native shader GL error 0x${error.toString(16)} during upload, draw or readback`);
      const read = library.createCanvas(frame.width, frame.height), out = library.createCanvas(frame.width, frame.height);
      read.getContext("2d").putImageData(new library.ImageData(upright(pixels, frame.width, frame.height), frame.width, frame.height), 0, 0);
      out.getContext("2d").drawImage(read, 0, 0);
      return { native: out, width: frame.width, height: frame.height, ...(frame.density ? { density: frame.density } : {}) };
    },
    dispose() {
      if (!native) return;
      try {
        native.makeCurrent();
        native.destroy();
      } finally {
        native = gl = source = null;
        programs.clear();
        textures.clear();
      }
    },
  };
}

/** A picture of the project made ready for a sampler, with every check of its size said by the picture's name. */
export async function textureSource(asset, file, limit, library, { stat, readFile }) {
  const name = asset.name || asset.id;
  if (asset.kind !== "image" || !asset.mimeType.startsWith("image/")) throw new Error(`native shader texture "${name}" must be an image asset, got ${asset.kind} (${asset.mimeType})`);
  if (asset.width === null || asset.height === null) throw new Error(`native shader texture "${name}" needs declared image dimensions before decoding`);
  assertSize(`native shader texture "${name}"`, asset.width, asset.height);
  if (asset.width > limit || asset.height > limit) throw new Error(`native shader texture "${name}" is ${asset.width}x${asset.height}, over this GPU's texture limit ${limit}px`);
  let bytes;
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error("asset URI is not a file");
    if (info.size > MAX_ENCODED) throw new Error(`file exceeds the ${MAX_ENCODED}-byte encoded-byte limit`);
    bytes = await readFile(file);
  } catch (error) {
    throw new Error(`native shader texture "${name}" could not be read from ${asset.uri}: ${error instanceof Error ? error.message : String(error)}`);
  }
  let image;
  try {
    image = await library.loadImage(bytes);
  } catch (error) {
    throw new Error(`native shader texture "${name}" is not a decodable image: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (image.width !== asset.width || image.height !== asset.height) throw new Error(`native shader texture "${name}" declared ${asset.width}x${asset.height} but decoded ${image.width}x${image.height}`);
  const native = library.createCanvas(image.width, image.height);
  native.getContext("2d").drawImage(image, 0, 0);
  return { native, width: image.width, height: image.height };
}
