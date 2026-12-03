// The moves of Pure Motion: ready transitions and finishes for a film script, beside the kit's pieces
// (kit.js). Every helper returns a node for p.compose(); times are seconds, local to the scene the node
// stands in. A film is led from scene to scene by one object and one accent colour: a bar that becomes the
// next ground (whip), a point the camera dives into until it fills the frame (dive), a frame that collapses
// into a line (toLine), a line that cuts a word in two (chrome with `cut`, cut, line), a picture that breaks
// into shards (shatter).
//
//   const x = fx(ctx, { w: 1080, h: 1920, accent: "#e9177d", night: "#0d0b1e" });   ctx = the argument of the film script
//
// Never edit this file in a project: write the film in film.js.

// Moments for the score, noted as kit.js notes them (globalThis.__pureMotionCues): what a move is, when it
// starts and when it lands, local to the node it returns.
const CUES = (globalThis.__pureMotionCues ??= new WeakMap());
const said = (n) => !n || typeof n !== "object" ? null : typeof n.text === "string" && n.text.trim() ? n.text : (n.children || []).map(said).find(Boolean) || null;
const cue = (node, kind, at = 0, lands = at, more = {}) => {
  if (node && typeof node === "object") CUES.set(node, [...(CUES.get(node) || []), { kind, label: said(node), at: +(+at).toFixed(3), lands: +(+lands).toFixed(3), ...more }]);
  return node;
};

const vec3 = (hex) => `vec3(${[1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(",")})`;
const r3 = (t) => +t.toFixed(3);

// y(x) of a CSS cubic bezier, as the engine eases by it (its ease-in and ease-in-out handles).
const EASE_IN = [0.55, 0.055, 0.675, 0.19], EASE_IN_OUT = [0.645, 0.045, 0.355, 1];
const bezier = ([x1, y1, x2, y2], x) => {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const at = (p1, p2, t) => 3 * (1 - t) * (1 - t) * t * p1 + 3 * (1 - t) * t * t * p2 + t * t * t;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (at(x1, x2, mid) < x) lo = mid; else hi = mid; }
  return at(y1, y2, (lo + hi) / 2);
};

// Type as polished metal: the picture's own alpha is the letter, shaded by a sky, a dark horizon and a
// ground that carries the accent; a light sweeps along it (u_sweep), and the letters part in two (u_split).
const CHROME = (accent) => `
vec4 pixel(vec2 uv){
  vec2 q=uv;
  if(uv.y<u_mid){ q.y+=u_split; if(q.y>u_mid) return vec4(0.0); } else { q.y-=u_split; if(q.y<u_mid) return vec4(0.0); }
  float a=texture(u_src,q).a;
  if(a<0.01) return vec4(0.0);
  vec2 px=4.0/u_resolution;
  float ay=texture(u_src,q+vec2(0.0,px.y)).a-texture(u_src,q-vec2(0.0,px.y)).a;
  float ax=texture(u_src,q+vec2(px.x,0.0)).a-texture(u_src,q-vec2(px.x,0.0)).a;
  float y=clamp((q.y-u_top)/(u_bot-u_top),0.0,1.0);
  vec3 c=mix(vec3(0.97,0.97,1.0), vec3(0.60,0.62,0.74), smoothstep(0.0,0.47,y));
  c=mix(c, vec3(0.07,0.06,0.13), smoothstep(0.49,0.54,y));
  c=mix(c, vec3(0.80,0.78,0.88), smoothstep(0.56,1.0,y));
  c+=${vec3(accent)}*0.22*smoothstep(0.54,0.72,y)*(1.0-smoothstep(0.72,1.0,y));
  c+=ay*0.55+abs(ax)*0.12;
  c+=exp(-pow((q.x-u_sweep)/0.07,2.0))*0.75+u_flash;
  return vec4(clamp(c,0.0,1.6)*a,a); }`;

// Any picture parted in two along a horizontal line.
const SPLIT = `
vec4 pixel(vec2 uv){
  vec2 q=uv;
  if(uv.y<u_mid){ q.y+=u_split; if(q.y>u_mid) return vec4(0.0); } else { q.y-=u_split; if(q.y<u_mid) return vec4(0.0); }
  return texture(u_src,q); }`;

// A picture torn for a few frames: bands shoved sideways and its colours pulled apart.
const GLITCH = `
float gh(float n){ return fract(sin(n*91.7)*43758.5); }
vec4 pixel(vec2 uv){
  float g=u_g, fr=floor(u_time*30.0), band=floor(uv.y*16.0);
  vec2 q=vec2(uv.x+(gh(band+fr*7.0)-0.5)*0.14*g*step(0.4,gh(band*3.0+fr)), uv.y);
  vec2 d=vec2(0.014*g,0.0);
  vec4 m=texture(u_src,q), r=texture(u_src,q+d), b=texture(u_src,q-d);
  return vec4(r.r, m.g, b.b, max(m.a,max(r.a,b.a))); }`;

// The node's own picture stood up as a panel in space and looked at from the side by a camera that goes
// around it (u_yaw, u_pitch), comes closer (u_dist; 2 fills the frame head-on) and looks along it (u_cx,
// u_cy, in panel heights). The far side of the panel sinks into the ground colour.
const TILT = (night) => `
vec4 pixel(vec2 uv){
  float asp=u_resolution.x*u_rows/u_resolution.y;       // the frame's own shape: the panel may be several frames tall
  vec2 suv=vec2(uv.x, uv.y*u_rows);
  if(suv.y>1.0) return vec4(0.0);
  vec2 sp=(suv-0.5)*vec2(asp,1.0); sp.y=-sp.y;
  float cr=cos(u_roll), sr=sin(u_roll); sp=mat2(cr,-sr,sr,cr)*sp;
  vec3 ta=vec3(u_cx,u_cy,0.0), ro=ta+u_dist*vec3(sin(u_yaw)*cos(u_pitch), sin(u_pitch), -cos(u_yaw)*cos(u_pitch));
  vec3 fw=normalize(ta-ro), rt=normalize(cross(vec3(0.0,1.0,0.0),fw)), up=cross(fw,rt);
  vec3 rd=normalize(fw*2.0+rt*sp.x+up*sp.y);
  vec3 col=${vec3(night)};
  float t=-ro.z/rd.z;
  if(t>0.0){ vec3 hp=ro+rd*t; vec2 puv=vec2(hp.x/asp+0.5, (0.5-hp.y)/u_rows);
    if(puv.x>0.0 && puv.x<1.0 && puv.y>0.0 && puv.y<1.0){
      vec2 edge=smoothstep(vec2(0.0),vec2(0.02),puv)*smoothstep(vec2(0.0),vec2(0.02)/vec2(1.0,u_rows),1.0-puv)*smoothstep(0.0,0.02/u_rows,puv.y)/max(smoothstep(0.0,0.02,puv.y),0.0001);
      col=mix(col, texture(u_src,puv).rgb*mix(1.0,0.5,smoothstep(u_dist,u_dist+0.7,t)), edge.x*edge.y); } }
  return vec4(col,1.0); }`;

// A dark ground with a soft light in a corner and dust drifting in three depths.
const DUST = (accent) => `
float dh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
vec4 pixel(vec2 uv){
  vec2 p=(uv-0.5)*vec2(u_resolution.x/u_resolution.y,1.0);
  vec3 col=vec3(0.020,0.017,0.045)+mix(vec3(0.10,0.05,0.20), ${vec3(accent)}, 0.15)*smoothstep(1.1,0.0,length(p-vec2(-0.3,-0.45)))*0.55;
  for(int L=0;L<3;L++){ float s=22.0+float(L)*17.0;
    vec2 g=p*s+vec2(u_time*(0.25+0.2*float(L)), -u_time*0.12*float(L+1)), id=floor(g), f=fract(g)-0.5;
    float r=dh(id+float(L)*9.0);
    float d=length(f-(vec2(dh(id+1.3),dh(id+7.1))-0.5)*0.7), tw=0.5+0.5*sin(u_time*3.0+r*40.0);
    col+=vec3(0.95,0.85,1.0)*smoothstep(0.07,0.0,d)*step(0.82,r)*tw*(0.35+0.25*float(L)); }
  col*=1.0-0.5*dot(p,p);
  return vec4(col,1.0); }`;

// Lines of speed flying out from a point: laid over a dive.
const STREAKS = (accent) => `
float sh(float n){ return fract(sin(n*12.9898)*43758.5453); }
vec4 pixel(vec2 uv){
  vec2 p=(uv-vec2(u_cx,u_cy))*vec2(u_resolution.x/u_resolution.y,1.0);
  float r=length(p), a=atan(p.y,p.x), col=0.0, tint=0.0;
  for(int L=0;L<3;L++){ float n=60.0+float(L)*45.0, turn=(a+3.14159)/6.28318*n, id=floor(turn), c=fract(turn);
    float rnd=sh(id+float(L)*31.0), z=fract(rnd*7.0+u_time*(1.5+rnd*2.0));
    float head=z*z*1.6, d=head-r, along=smoothstep(0.05+z*0.5,0.0,d)*step(0.0,d);
    float v=along*smoothstep(0.45,0.1,abs(c-0.5))*step(0.55,sh(id*3.1+float(L)))*(0.3+z);
    col+=v; tint+=v*step(0.6,rnd); }
  float k=u_amount*smoothstep(0.05,0.3,r);
  vec3 rgb=mix(vec3(1.0), ${vec3(accent)}, clamp(tint/max(col,0.001),0.0,1.0));
  float al=clamp(col*k,0.0,1.0);
  return vec4(rgb*al, al); }`;

// A picture broken into shards that fly apart from a point, turning as they go.
const SHATTER = `
float xh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
vec2 cellOf(vec2 uv, out float tri){ vec2 g=uv*vec2(u_n*u_resolution.x/u_resolution.y,u_n), id=floor(g), f=fract(g);
  tri=(xh(id)<0.5 ? step(f.x,f.y) : step(1.0-f.x,f.y)); return id; }
vec4 pixel(vec2 uv){
  float k=u_k; if(k<=0.0) return texture(u_src,uv);
  vec2 n=vec2(u_n*u_resolution.x/u_resolution.y,u_n); vec4 best=vec4(0.0);
  for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){
    vec2 id=floor(uv*n)+vec2(float(i),float(j));
    for(int t=0;t<2;t++){ float tri=float(t), rnd=xh(id+tri*17.0);
      vec2 c=(id+0.5)/n, dir=normalize(c-vec2(u_cx,u_cy)+0.001)*(0.35+rnd)+vec2(0.0,0.25*k);
      vec2 moved=c+dir*k*k*1.4; float ang=(rnd-0.5)*9.0*k, sc=1.0-0.5*k;
      vec2 q=uv-moved; q.x*=u_resolution.x/u_resolution.y; q=mat2(cos(ang),sin(ang),-sin(ang),cos(ang))*q/sc; q.x/=u_resolution.x/u_resolution.y;
      vec2 src=c+q; float st; vec2 sid=cellOf(src,st);
      if(sid==id && st==tri){ vec4 s=texture(u_src,src); s.rgb*=1.0+0.5*(rnd-0.5)*k; s*=1.0-smoothstep(0.75,1.0,k); if(s.a>best.a) best=s; } } }
  return best; }`;

/** `w`, `h`: the film's frame. `accent`: its one accent colour. `night`: its dark ground. */
export function fx({ frame, rect }, base = {}) {
  const B = { w: 1080, h: 1920, accent: "#e9177d", night: "#0d0b1e", ...base }, W = B.w, H = B.h;
  const BLUR = { samples: 12, shutter: 0.9 };
  const full = (o, children) => frame({ x: 0, y: 0, width: W, height: H, layout: "none", ...o }, children);
  // A shader refuses a picture that paints outside its box, so what it is given is clipped first.
  const boxed = (children) => [full({ clip: true }, children)];
  const param = (name, keyframes) => ({ property: "effectParam", effectIndex: 0, effectParam: name, keyframes });
  const keys = (v, dur) => Array.isArray(v[0]) ? v.map(([at, value]) => ({ at: r3(at), value, easing: "ease-in-out" }))
    : [{ at: 0, value: v[0], easing: "ease-in-out" }, { at: r3(dur - 0.02), value: v[1] }];
  const when = (o) => (o.at != null ? { at: o.at } : {});
  const PAD = 0.04;

  /** Keyframes of one property stepping through values on the music's hits: into each step it gathers speed
   *  up to the hit, then settles. steps: [{ t, v }]. o.push: where it starts from, settling in 0.2 s; o.drift:
   *  the share of the way it creeps between hits; o.end: where it ends. */
  const steps = (list, dur, start = 0, o = {}) => {
    const kf = o.push ? [{ at: 0, value: o.push, easing: "house" }, { at: 0.2, value: start, easing: "hold" }] : [{ at: 0, value: start, easing: "hold" }];
    let prev = start, last = kf[kf.length - 1].at;
    list.forEach(({ t, v }, n) => {
      const gap = t - last, room = (list[n + 1]?.t ?? dur) - t;
      if (gap < 0.1 || room < 0.1) return;
      const pre = Math.min(0.12, gap * 0.4), post = Math.min(0.26, room * 0.5), drift = o.drift ?? 0;
      kf[kf.length - 1].easing = drift ? "ease-in-out" : "hold";
      kf.push({ at: r3(t - pre), value: prev + drift * (v - prev), easing: "ease-in" }, { at: r3(t), value: prev + 0.6 * (v - prev), easing: "house" }, { at: r3(t + post), value: v, easing: "hold" });
      prev = v; last = t + post;
    });
    if (o.end != null && dur - 0.02 - last > 0.1) { kf[kf.length - 1].easing = "ease-in-out"; kf.push({ at: r3(dur - 0.02), value: o.end }); }
    return kf;
  };
  /** A value going from `from` to `to` in steps on the hits (a camera's angle, a ring's turn). hits: [{ t, s }]. */
  const stepped = (hits, dur, from, to) => steps(hits.map((h, n) => ({ t: h.t, v: r3(from + (to - from) * (n + 1) / (hits.length + 1)) })), dur, from, { drift: 0.25, end: to });

  const MOVES = [[1, 0.2, 1], [-1, -0.3, -1], [0.3, 1, 0.6], [-0.4, -1, -0.8], [0.9, -0.6, 1], [-0.9, 0.5, -0.6]];
  /** The picture dances: children pushed in from a side on the cut, then shoved and tilted on the hits.
   *  Give it the strong hits only and never two in half a second: a move on every weak beat is a twitch.
   *  hits: [{ t, s }], t local to the scene, s the hit's strength 0..1.2. o: dur (the scene's), amp, side (1 or -1). */
  const dance = (children, hits, o) => {
    const amp = o.amp ?? 1, side = o.side ?? 1, n0 = o.turn ?? 0;
    const of = (k, size) => hits.map((h, n) => ({ t: h.t, v: r3(MOVES[(n + n0) % MOVES.length][k] * size * (0.45 + 0.55 * h.s) * amp) }));
    const node = full({ origin: "center", animate: [{ property: "offsetX", keyframes: steps(of(0, 46), o.dur, 0, { push: 150 * side * amp }) },
      { property: "offsetY", keyframes: steps(of(1, 34), o.dur, 0, { push: -60 * side * amp }) }, { property: "rotation", keyframes: steps(of(2, 1.5), o.dur, 0, { push: 2.2 * side * amp }) }] }, children);
    for (const h of hits) cue(node, "hit", h.t, h.t, { strength: h.s });
    return node;
  };

  /** A node that arrives fast from a side, smeared by its own speed. o: at, from (px it starts away), axis
   *  ("x" | "y"), dur, stretch (how much longer it is while it flies, 1.5). */
  const whip = (node, o = {}) => cue(full({ origin: "center", motionBlur: BLUR, ...when(o),
    animate: [{ property: o.axis === "y" ? "offsetY" : "offsetX", keyframes: [{ at: 0, value: o.from ?? W * 0.4, easing: "house" }, { at: o.dur ?? 0.12, value: 0 }] },
      ...(o.stretch ? [{ property: o.axis === "y" ? "scaleY" : "scaleX", keyframes: [{ at: 0, value: o.stretch, easing: "house" }, { at: o.dur ?? 0.12, value: 1 }] }] : [])] }, [node]), "whip", 0, o.dur ?? 0.12);

  /** A bar in the accent that sweeps over the frame and is the next scene's ground: end the scene when it has
   *  covered the frame, and start the next on that colour. o: at, dur, color, from ("left" | "right"). */
  const bar = (o = {}) => cue(full({ background: o.color || B.accent, motionBlur: BLUR, ...when(o),
    animate: [{ property: "offsetX", keyframes: [{ at: 0, value: (o.from === "right" ? 1 : -1) * W, easing: "ease-in" }, { at: o.dur ?? 0.16, value: 0 }] }] }, []), "bar", 0, o.dur ?? 0.16);

  /** Type as polished metal. children: white text on nothing. o.top, o.bottom: where the letters' tops and
   *  feet are, px from the frame's top (the shading runs between them); o.sweeps: times a light runs along it;
   *  o.cut: when it is cut in two and its halves leave, 0.05 s or later (put line({ at }) over it and the next thing under it);
   *  o.dur: the node's lifetime, needed with sweeps or a cut; o.animate: more tracks of its own. */
  const chrome = (children, o) => {
    const sweep = [{ at: 0, value: -0.3, easing: "hold" }], cut = o.cut;
    for (const t of o.sweeps || []) sweep.push({ at: r3(t), value: -0.3, easing: "ease-in-out" }, { at: r3(t + 0.7), value: 1.3, easing: "hold" });
    const node = full({ clip: true, origin: "center", ...when(o),
      effects: [{ kind: "shader", params: { glsl: CHROME(B.accent), split: 0, sweep: -0.3, flash: 0, mid: (o.mid ?? (o.top + o.bottom) / 2) / H, top: o.top / H, bot: o.bottom / H } }],
      animate: [...(sweep.length > 1 ? [param("sweep", sweep)] : []),
        ...(cut != null ? [param("flash", [...(cut > 0.11 ? [{ at: 0, value: 0, easing: "hold" }] : []), { at: r3(Math.max(0, cut - 0.1)), value: 0, easing: "ease-in" }, { at: r3(cut), value: 0.9, easing: "house" }, { at: r3(cut + 0.3), value: 0 }]),
          param("split", [{ at: 0, value: 0, easing: "hold" }, { at: r3(cut + 0.03), value: 0, easing: "ease-in" }, { at: r3(cut + (o.cutDur ?? 0.55)), value: 0.75 }])] : []),
        ...(o.animate || [])] }, boxed(children));
    for (const t of o.sweeps || []) cue(node, "sweep", t, t + 0.7);
    if (cut != null) cue(node, "cut", cut, cut + (o.cutDur ?? 0.55));
    return node;
  };

  /** Any picture cut in two along a horizontal line at `at`, its halves leaving up and down. o: at, dur, mid (px). */
  const cut = (children, o) => cue(full({ clip: true, effects: [{ kind: "shader", params: { glsl: SPLIT, split: 0, mid: (o.mid ?? H / 2) / H } }],
    animate: [param("split", [{ at: 0, value: 0, easing: "hold" }, { at: r3(o.at), value: 0, easing: "ease-in" }, { at: r3(o.at + (o.dur ?? 0.55)), value: 0.75 }])] }, boxed(children)), "cut", o.at, o.at + (o.dur ?? 0.55));

  /** The line that cuts: it shoots across the frame at `at` and dies out. o: at, y, color. */
  const line = (o) => cue(frame({ x: 0, y: (o.y ?? H / 2) - 4, width: W, height: 8, layout: "none", origin: "center", background: o.color || "#ffffff", shadow: { x: 0, y: 0, blur: 60, color: B.accent },
    at: r3(Math.max(0, o.at - 0.13)), duration: 0.53,
    animate: [{ property: "scaleX", keyframes: [{ at: 0, value: 0, easing: "house" }, { at: 0.13, value: 1 }] }, { property: "opacity", keyframes: [{ at: 0, value: 1, easing: "hold" }, { at: 0.2, value: 1, easing: "ease-in-out" }, { at: 0.5, value: 0 }] }] }, []), "line", r3(o.at - Math.max(0, o.at - 0.13)), r3(o.at - Math.max(0, o.at - 0.13)));

  /** A picture torn for a few frames at a time. o.bursts: [[from, to, amount 0..1]], seconds; the first may start at 0. */
  const glitch = (children, o) => {
    const kf = [];
    for (const [a, b, v] of o.bursts) { if (a > 0.001) kf.push({ at: r3(a - 0.001), value: 0, easing: "hold" }); kf.push({ at: r3(a), value: v, easing: "house" }, { at: r3(b), value: 0, easing: "hold" }); }
    if (kf[0].at > 0) kf.unshift({ at: 0, value: 0, easing: "hold" });
    const node = full({ clip: true, ...when(o), effects: [{ kind: "shader", params: { glsl: GLITCH, g: 0 } }], animate: [param("g", kf)] }, boxed(children));
    for (const [a, b, v] of o.bursts) cue(node, "glitch", a, b, { strength: v });
    return node;
  };

  /** The camera dives into a point of the scene until what is there fills the frame: put a box of the accent
   *  at (x, y), end the scene when the dive ends, and start the next with toLine() or on that colour.
   *  o: x, y, at, dur, to (how many times closer, 30); blur: false for no smear at all. */
  const dive = (children, o) => {
    const from = r3(o.at), end = r3(o.at + (o.dur ?? 0.33)), to = o.to ?? 30, dx = W / 2 - o.x, dy = H / 2 - o.y;
    const scale = { property: "scale", keyframes: [{ at: 0, value: 1, easing: "hold" }, { at: from, value: 1, easing: "ease-in" }, { at: end, value: to }] };
    if (o.blur === false) {
      const track = (property, value) => ({ property, keyframes: [{ at: 0, value: 0, easing: "hold" }, { at: from, value: 0, easing: "ease-in-out" }, { at: end, value }] });
      return cue(frame({ x: o.x - W / 2, y: o.y - H / 2, width: W, height: H, layout: "none", origin: "center", animate: [scale, track("offsetX", dx), track("offsetY", dy)] },
        [frame({ x: dx, y: dy, width: W, height: H, layout: "none" }, children)]), "dive", o.at, end);
    }
    // The engine draws a blurred node a dozen times a frame for all its life, still or not: a dive blurred its
    // whole scene for seconds before it moved. So the scene is drawn plain until the dive is about to start and
    // blurred from then on, each behind a gate that shows it when the other is hidden; the gates switch on the
    // frame's time, so every sample of a blurred frame is kept. The blur starts PAD before the move: more than
    // half a shutter at 24 fps or faster, so no frame that was smeared is drawn plain.
    // One level deeper than a dive that is always blurred (a film nests eight at most): the blurred scene turns
    // about the frame's centre instead of a box of its own around the point, and its offset is what puts the
    // point where it was, (centre - point)(scale + share of the way - 1), drawn from the same curves the engine
    // eases a dive by (ease-in the scale, ease-in-out the way), keyed every STEP s.
    const STEP = 0.002, a = r3(Math.max(0, from - PAD)), keys = (v) => {
      const kf = [{ at: 0, value: 0, easing: "hold" }, ...(from > 0 ? [{ at: from, value: 0, easing: "linear" }] : [])];
      for (let n = 1, t = r3(from + STEP); t < end - STEP / 2; t = r3(from + ++n * STEP)) {
        const u = (t - from) / (end - from), s = 1 + (to - 1) * bezier(EASE_IN, u), k = bezier(EASE_IN_OUT, u);
        kf.push({ at: t, value: +(v * (s + k - 1)).toFixed(2), easing: "linear" });
      }
      kf.push({ at: end, value: +(v * to).toFixed(2) });
      return kf;
    };
    const gate = (shown, node) => full({ animate: [{ property: "opacity", keyframes: [{ at: 0, value: shown ? 0 : 1, easing: "hold" }, { at: a, value: shown ? 1 : 0, easing: "hold" }] }] }, [node]);
    const blurred = full({ origin: "center", motionBlur: BLUR, animate: [scale, { property: "offsetX", keyframes: keys(dx) }, { property: "offsetY", keyframes: keys(dy) }] }, children);
    return cue(a > 0 ? full({}, [gate(false, full({}, children)), gate(true, blurred)]) : blurred, "dive", o.at, end);
  };

  /** A frame full of the accent that collapses into a thin line across the middle and goes out: what a dive or
   *  a bar ended on becomes the line the next thing opens from. Put it over the scene. o: at, dur, color, width
   *  (the line's share of the frame, 0.6), y (the line's centre, px), hold (how long the line stays, 0.3). */
  /** An iris: the next scene is seen through a disc that grows from a point until it is the whole frame, the scene
   *  itself standing still behind it. Wraps the scene that comes in, which is composed from the moment the iris opens,
   *  over the scene before it: p.compose(x.iris([k.scene(...)], { x, y }), { at, dur }). o: x, y (where it opens; the
   *  middle), dur (0.45), at (0: when the scene's own life begins). */
  const iris = (children, o = {}) => {
    const d = o.dur ?? 0.45, cx = o.x ?? W / 2, cy = o.y ?? H / 2, reach = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) * 1.03;
    const t = (property, from, to) => ({ property, from, to, at: o.at ?? 0, duration: d, easing: [0.7, 0, 0.2, 1] });
    // the disc is a round box that cuts what is in it; what is in it moves against the box's corner, so it stays put
    return cue(frame({ x: cx - 1, y: cy - 1, width: 2, height: 2, layout: "none", clip: true, radius: reach,
      animate: [t("positionX", cx - 1, cx - reach), t("positionY", cy - 1, cy - reach), t("width", 2, 2 * reach), t("height", 2, 2 * reach)] },
      [frame({ x: 1 - cx, y: 1 - cy, width: W, height: H, layout: "none", animate: [t("positionX", 1 - cx, reach - cx), t("positionY", 1 - cy, reach - cy)] }, children)]), "iris", o.at ?? 0, (o.at ?? 0) + d);
  };

  const toLine = (o = {}) => { const d = o.dur ?? 0.24, hold = o.hold ?? 0.3, dy = (o.y ?? H / 2) - H / 2;
    return cue(full({ origin: "center", background: o.color || B.accent, ...when(o), duration: r3(d + hold + 0.17),
      animate: [{ property: "scaleY", keyframes: [{ at: 0, value: 1, easing: "house" }, { at: d, value: 6 / H }] }, { property: "scaleX", keyframes: [{ at: 0, value: 1, easing: "house" }, { at: d, value: o.width ?? 0.6 }] },
        ...(dy ? [{ property: "offsetY", keyframes: [{ at: 0, value: 0, easing: "house" }, { at: d, value: dy }] }] : []),
        { property: "opacity", keyframes: [{ at: 0, value: 1, easing: "hold" }, { at: r3(d + hold), value: 1, easing: "ease-in-out" }, { at: r3(d + hold + 0.16), value: 0 }] }] }, []), "collapse", 0, d); };

  /** Two covers that open from a line and uncover what is under them. o: at, dur, color, y (the line, px). */
  const open = (o = {}) => { const y = o.y ?? H / 2;
    return [true, false].map((top) => (top ? (node) => cue(node, "open", o.at ?? 0, (o.at ?? 0) + (o.dur ?? 0.5)) : (node) => node)(frame({ x: 0, y: top ? y - H : y, width: W, height: H, layout: "none", background: o.color || B.night, motionBlur: BLUR,
      animate: [{ property: "offsetY", keyframes: [{ at: 0, value: 0, easing: "hold" }, { at: r3(o.at ?? 0.01), value: 0, easing: "ease-in-out" }, { at: r3((o.at ?? 0) + (o.dur ?? 0.5)), value: (top ? -1 : 1) * (Math.max(y, H - y) + 20) }] }] },
      [rect({ x: 0, y: top ? H - 6 : 0, width: W, height: 6, fill: "#ffffff" })]))); };

  /** A word with rows of its echo above and below, sliding against each other. row(color) returns the line as a
   *  node at y 0 of a box W wide and o.gap high. o: y (the word's box top), gap, rows (3 a side), ink ("#rrggbb"), dur, drift. */
  const echo = (row, o) => {
    const rows = [], n = o.rows ?? 3, ink = o.ink || B.night, drift = o.drift ?? 70;
    for (let r = -n; r <= n; r++) if (r) { const k = Math.abs(r), side = r % 2 ? 1 : -1;
      rows.push(frame({ x: 0, y: o.y + r * o.gap, width: W, height: o.gap, layout: "none", at: r3((o.at ?? 0) + 0.033 * (1 + k)),
        animate: [{ property: "offsetX", keyframes: [{ at: 0, value: side * drift * 2, easing: "house" }, { at: 0.2, value: side * drift * 0.5, easing: "ease-in-out" }, { at: r3(o.dur - 0.033 * (2 + k) - 0.01), value: -side * drift }] }] },
        [row(ink + ["2e", "22", "16", "10", "0c"][Math.min(k, 5) - 1])])); }
    return [...rows, frame({ x: 0, y: o.y, width: W, height: o.gap, layout: "none", ...when(o) }, [row(ink)])];
  };

  /** A scene of interface looked at from the side. cam: yaw, pitch, dist, cx, cy, roll, each [from, to] or
   *  [[t, v], ...]; yaw may be keyframes made by stepped(). o.dur: the scene's length. o.rows: how many frames
   *  tall the panel is (children are placed down to h * rows): the camera then travels along it, cy 0 on its
   *  first frame and -1 on its second, with no cut between two interfaces. */
  const tilt = (children, cam, o) => {
    const track = (name, v, rest) => param(name, v && v[0] && typeof v[0] === "object" && !Array.isArray(v[0]) ? v : keys(v ?? [rest, rest], o.dur));
    const first = (v, rest) => (v ? (Array.isArray(v[0]) ? v[0][1] : typeof v[0] === "object" ? v[0].value : v[0]) : rest);
    const rows = o.rows ?? 1, tall = { x: 0, y: 0, width: W, height: H * rows, layout: "none", clip: true };
    return frame({ ...tall, ...when(o),
      effects: [{ kind: "shader", params: { glsl: TILT(o.ground || B.night), rows, yaw: first(cam.yaw, 0), pitch: first(cam.pitch, 0), dist: first(cam.dist, 2), cx: first(cam.cx, 0), cy: first(cam.cy, 0), roll: first(cam.roll, 0) } }],
      animate: [track("yaw", cam.yaw, 0), track("pitch", cam.pitch, 0), track("dist", cam.dist, 2), track("cx", cam.cx, 0), track("cy", cam.cy, 0), track("roll", cam.roll, 0)] },
      [frame({ ...tall, background: o.ground || B.night }, children)]);
  };

  /** Lines of speed out of a point, over the scene: with a dive. o: x, y (px), at, dur. */
  const streaks = (o = {}) => { const d = o.dur ?? 0.4;
    return full({ ...when(o), duration: d, effects: [{ kind: "shader", params: { glsl: STREAKS(B.accent), amount: 0, cx: (o.x ?? W / 2) / W, cy: (o.y ?? H / 2) / H } }],
      animate: [param("amount", [{ at: 0, value: 0, easing: "ease-in" }, { at: r3(d * 0.6), value: 1, easing: "ease-in-out" }, { at: r3(d - 0.01), value: 0 }])] }, []); };

  /** A picture that breaks into shards flying apart from a point at `at`. o: at, dur (0.9), x, y (px), n (shards a frame's height, 9). */
  const shatter = (children, o) => cue(full({ clip: true, effects: [{ kind: "shader", params: { glsl: SHATTER, k: 0, n: o.n ?? 9, cx: (o.x ?? W / 2) / W, cy: (o.y ?? H / 2) / H } }],
    animate: [param("k", [{ at: 0, value: 0, easing: "hold" }, { at: r3(o.at), value: 0, easing: "ease-in" }, { at: r3(o.at + (o.dur ?? 0.9)), value: 1 }])] }, boxed(children)), "shatter", o.at, o.at + (o.dur ?? 0.9));

  /** Corner brackets around a box, in the accent, that pop in: something being measured or stretched. o: x, y, w, h, at, size. */
  const brackets = (o) => { const s = o.size ?? 28, t = 5, c = o.color || B.accent;
    const corner = (x, y, fx_, fy) => [rect({ x: fx_ ? x - s : x, y: fy ? y - t : y, width: s, height: t, fill: c }), rect({ x: fx_ ? x - t : x, y: fy ? y - s : y, width: t, height: s, fill: c })];
    return cue(frame({ x: 0, y: 0, width: W, height: H, layout: "none", origin: "center", ...when(o), motion: { enter: { from: { scale: 1.08, opacity: 0 }, duration: 0.18, easing: "house" } } },
      [...corner(o.x, o.y, false, false), ...corner(o.x + o.w, o.y, true, false), ...corner(o.x, o.y + o.h, false, true), ...corner(o.x + o.w, o.y + o.h, true, true)]), "brackets", 0, 0.18); };

  /** A dark ground with drifting dust, for chrome type. */
  const dust = (o = {}) => rect({ x: 0, y: 0, width: W, height: H, fill: "#07060f", ...when(o), effects: [{ kind: "shader", params: { glsl: DUST(B.accent) } }] });

  return { whip, bar, iris, chrome, cut, line, glitch, dive, streaks, shatter, brackets, toLine, open, echo, tilt, dust, dance, steps, stepped, BLUR };
}
