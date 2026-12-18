# Writing a film with the kit

The whole of what a film script is made from: the contract of the script, the kit's pieces (`kit/kit.js`), its moves
(`kit/fx.js`) and the raw nodes for what the kit has no piece for. How to install and run the engine is in
[AGENTS.md](../AGENTS.md).

## One script, one scene, one world

A film is one `film.js` and, for most films, **one scene** of the film's length: one thing (a window, a phone, a
card, a word) stands in it for the whole film under one camera, and everything else is its child for a part of the
film. Scenes placed one after another are hard cuts; a film made of a scene a point is a slide deck.

```js
import { kit, beats } from "./lib/kit.js";

export default async (ctx) => {
  const { frame, rect } = ctx;
  const W = 1080, H = 1920, T = 12;                  // the frame and the film's seconds
  const C = { ground: "#f3ece0", far: "#eadfcd", ink: "#2a2118", accent: "#d9541e" };
  const p = await ctx.project({ size: `${W}x${H}`, fps: 30, background: C.ground });
  const font = await p.add("assets/fonts/manrope/manrope-all-normal.woff2");
  const k = kit(ctx, { font, weight: 700, ink: C.ink, accent: C.accent, frame: { w: W, h: H } });
  const b = beats(120, 0.0);                         // the track's tempo and its first beat

  // One camera for the whole film: a slow drift from the first frame to the last (the `linear`
  // keys), and two or three decided moves on the main moments (`ease-in-out`): in on a detail, out
  // to the thing filling the frame, out to the whole. `s` is how close it is, `y` lifts the picture.
  const SHOTS = [
    { at: 0, s: 1, y: 0 }, { at: b(2), s: 1.02, y: 0, easing: "linear" },
    { at: b(4), s: 1.5, y: 600, easing: "ease-in-out" }, { at: b(7), s: 1.54, y: 610, easing: "linear" },
    { at: b(9), s: 1.15, y: 0, easing: "ease-in-out" }, { at: b(15), s: 1.19, y: 0, easing: "linear" },
    { at: b(17), s: 1, y: 0, easing: "ease-in-out" }, { at: T, s: 1.03, y: 0, easing: "linear" },
  ];
  // A plane of the world under that camera: `depth` 1 is where the camera looks; less is further
  // away and moves less, so the planes part as the camera travels. Everything the film shows
  // stands in a plane: nothing is laid over the picture outside the camera.
  const plane = (depth, children) => frame({ x: 0, y: 0, width: W, height: H, layout: "none", origin: "center", animate: [
    { property: "scale", keyframes: SHOTS.map(({ at, s, easing }) => ({ at, value: 1 + (s - 1) * depth, easing })) },
    { property: "offsetY", keyframes: SHOTS.map(({ at, y, easing }) => ({ at, value: y * depth, easing })) },
  ] }, children);

  // What is there for a part of the film only: a box with a life of its own. Times inside it
  // count from its `at`; it leaves by its `exit` when its life ends.
  const part = (at, dur, children, w, h) => frame({ x: 0, y: 0, width: w, height: h, layout: "none", at, duration: dur,
    motion: { enter: { from: { y: 40 }, duration: 0.4 }, exit: { to: { y: -40 }, duration: 0.3 } } }, children);

  // The one thing: one node for the whole film, standing in the middle of the frame. What it shows
  // are its children, laid out in its own pixels: what a part does at the top, the film's line for
  // that part at its foot.
  const SW = 760, SH = 1500, IN = 70, LINE = 1250;
  const phone = frame({ x: (W - SW) / 2, y: (H - SH) / 2, width: SW, height: SH, layout: "none", radius: 90, background: "#ffffff", clip: true,
    shadow: { x: 0, y: 40, blur: 80, color: "#2a211833" } }, [
    part(0, b(8), [k.T("Monday", { x: IN, y: 110, size: 96 }),
      k.pop([k.T("Yoga 9:00", { x: 40, y: 50, size: 64 })], { x: IN, y: 300, w: SW - 2 * IN, h: 190, bg: C.ground, radius: 36, at: 0.2 }),
      k.pop([k.T("Run 18:30", { x: 40, y: 50, size: 64 })], { x: IN, y: 520, w: SW - 2 * IN, h: 190, bg: C.ground, radius: 36, at: b(5) }),
      k.rise("Post a class", { x: IN, y: LINE, role: "lead" })], SW, SH),
    part(b(8), b(8), [k.T("Booked", { x: IN, y: 110, size: 96 }),
      k.count(12, { x: IN, y: 300, size: 420, at: 0.3, dur: b(4), color: C.accent }),
      k.rise("Seats fill", { x: IN, y: LINE, role: "lead" })], SW, SH),
    part(b(16), T - b(16), [k.T("Full room", { x: IN, y: 110, size: 96 }),
      k.check({ x: IN, y: 320, size: 260, at: 0.4 }),
      k.rise("Nook", { x: IN, y: LINE, role: "lead", at: 0.3 })], SW, SH),
  ]);

  p.compose(k.scene([
    plane(0.3, [rect({ x: -200, y: 120, width: 700, height: 700, radius: 350, fill: C.far }),
      rect({ x: 560, y: 1150, width: 820, height: 820, radius: 410, fill: C.far })]),
    plane(1, [phone]),
  ], { w: W, h: H, bg: C.ground, dur: T, push: 1 }), { at: 0, dur: T, name: "film" });

  const sound = await p.add("assets/audio/mix.m4a");   // the film's sound, laid from its start
  p.cut(sound, { at: 0, dur: T });
};
```

The script's contract:

1. `ctx.project({ size, fps, background })` once. `p.add(file)` brings a file of the film's folder in (a font, a
   picture, a video, a sound) and returns its handle; the path is from the folder.
2. `p.compose(node, { at, dur, name })` places a scene; `p.cut(handle, { at, dur, from })` a sound or a video clip.
3. A node lives from its `at` to the end of the box it is in, unless it has a `duration`; what it does must end
   inside its life. `x`, `y` are pixels from the top left of the box it stands in, and every `at` counts from the
   start of that box's life.
4. The one thing is there at `at: 0` with something on it: the first frame is never empty.
5. One camera (`SHOTS` above): a drift that never stops and two or three decided moves. Everything stands in a
   `plane` of it; a text laid over the picture outside the camera makes the film a slide with a caption.
6. Main moments stand on the track's beats (`b(n)` of `beats(bpm, first)`).

One box that goes through states with no cut is `k.morph`; a number that grows is `k.count`; a line that draws
itself is `k.draw`. They are pieces of the kit, never written by hand.

## The pieces

`const k = kit(ctx, { font, fallback, weight, ink, accent, muted, frame: { w: W, h: H } })`. Every helper returns a
node; `x, y` are pixels from the top left of the box it stands in, `at` is
seconds from the start of that box's life (a scene, or a parent box).

| Piece | What it is |
| --- | --- |
| `k.scene(children, { w, h, bg, dur, push })` | the root of a scene: background and a slow push; a push alone is too slow to count as motion, so two seconds in which nothing arrives or changes still stand still; the push (`1.04`) grows the picture around its middle, so what stands near an edge goes 4% further out by the scene's end |
| `k.backdrop({ look, dur, color, floor, light, lightAt, drift })` | a lit ground instead of a flat colour, the first child of a scene: `k.scene([k.backdrop({ look: "stage", dur: D }), ...], { ..., dur: D })`. Looks: `"window"` (dark warm plaster, a window's light on it), `"studio"` (light seamless paper, a floor, a soft spot), `"stage"` (dark, a pool of light on the floor), `"night"` (near black, a glow in the light colour, the accent by default); the light drifts slowly over `dur`. `color` the wall, `floor`, `light` its colour; `lightAt: { x, y }` (shares of the frame) puts the light behind what the scene shows, never under a line of text in the same colour as the light. One look for the whole film, or one for its dark scenes and one for its light ones |
| `k.T(text, { x, y, role, size, w, color, weight, align, lines, at, track })` | a line of text, there from the start; `role` gives its size, weight and colour from the layout norms: `big`, `title`, `lead`, `body`, `label` for the film's own words, `ui-title`, `ui-body`, `ui-label` for text inside a card that stands for an app's screen (an interface's sizes, smaller); `k.rise` and `k.type` take a role too, `k.size(role)` says its size |
| `k.rise(text, { x, y, size, at, color, dur, w, weight, by, leading, stagger })` | a line whose words rise through a mask one by one; a text with `"\n"` rises line after line, each in its own mask |
| `k.type(text, { x, y, w, role, size, at, dur, wait, blink, caret, lines, color, weight })` | text typed letter by letter (a chat message, a search field) with a caret: it blinks `wait` seconds before the first letter, stands behind the letters while they come, blinks `blink` seconds after; a field the video types into with no click on it is this, not a `k.cursor` step |
| `k.count(4003, { x, y, role, size, at, dur, from, decimals, thousands, prefix, suffix, color, align })` | a number that counts up to its value ("4,003" from 0), every digit as wide as the next so the line stands still: a figure of the brief, never typed frame by frame; `suffix: " km"`, `decimals: 1` |
| `k.draw("M0 200 C120 40 200 220 320 120", { x, y, w, h, color, width, at, dur, fill })` | a line that draws itself: a route, a chart's curve, a signature; the line as path data in the pixels of its box; `fill` a colour the shape takes once the line is whole |
| `k.underline({ x, y, w, at, h, color, dur })` | a bar that draws itself from the left |
| `k.pop(children, { x, y, w, h, at, bg, radius, shadow, dur, from, lift, clip })` | a box that pops in: a card, a chat bubble, a badge; children are inside it |
| `k.slide(children, { x, y, w, h, at, from, bg, radius, dur, distance, blur, clip })` | a box that slides in from `bottom`, `top`, `left` or `right`: a window, a panel |
| `k.wipe(children, { x, y, w, h, at, from, bg, radius, dur })` | a box uncovered by a wipe |
| `k.pill(label, { x, y, role, size, icon, at, press, bg, color, weight, w, radius, shadow })` | a button or a chip laid out around its label (and its `icon`, a built-in icon's name: "check", "download", "arrow-right"...); its width follows the label, its size by default `ui-body`; `press` the second it is pressed (in the same time as `at`): it dips there, and a `k.cursor` click must land on it then |
| `k.status(label, { x, y, icon, at, press, bg, color, iconColor })` | a dark status pill with an icon ("Reading your brief", "Exported · 1080 × 1080"): a pill laid out around its icon and label |
| `k.card(children, { x, y, w, h, padding, gap, layout, align, bg, radius, shadow, at, from })` | a card the engine lays out: its children one under another (`layout: "row"` beside each other), `gap` apart, `padding` from its edges, as tall as they need; give it `w` so its rows span it; children are texts with `hug: true` or a role, `k.item`, `k.pill`, `k.slider`, never placed by hand |
| `k.item(label, value, { icon, iconColor, leftRole, rightRole, color })` | a row of a card spanning it: an icon and a label at its start, a value at its end |
| `k.slider({ w, from, to, at, dur, color, track, labels, badge, badgeAt })` | a slider whose fill and knob move as one, from `from` to `to` (shares of `w`) over `dur`; its knob is a drag a `k.cursor` `drag` must make, from where it starts to where it ends at those times; `labels` the words under it (`["720", "1080", "1440"]` spread from end to end, or `[{ at: 0.5, text: "1080" }]`) and `badge` a pill riding over the knob (`"Best"`, from `badgeAt`, the drag's end by default), both placed by the kit, never by hand |
| `k.check({ x, y, size, at, bg, color, clicked })` | a round tick that pops in; `clicked: true` when a click ticks it (a checkbox): a `k.cursor` click lands on it at its `at` |
| `k.picture(handle, { x, y, w, h, at, from, radius, shadow, fit, dur, look })` | a picture or a video in a rounded box; `from: "pop"` or a side; `look` draws it in a ready look: `"halftone"` (print dots), `"crt"` (a tube screen), `"glitch"`, `"aberration"`, `"bloom"`, `"light-leak"`, one or a list |
| `k.morph([{ at, card, turn }, ...], { shadow, enter })` | one box that turns from state to state with no cut: a field that becomes a status line, the status line opening into a card, the card growing into the next and folding back into a status; each `card` a `k.card`, `k.pill` or `k.status` (no size: the engine lays it out and the kit measures it; no `x`, `y`: it stands in the middle of the frame); `at` the second the turn into it begins, `turn` how long it takes (0.4); the times inside a state (an item's `at`, a pill's `press`) count from its own `at`. The ground, its colour and corners turn as one box and what stands in a state is seen only inside it; `shadow` a colour. Keep it in a const: `k.outro(logo, { from: box })` takes it away at the end |
| `k.turn(cardA, cardB, { at, dur })` | one card turning into another: `k.morph` of two states whose cards stand where they were placed and keep the scene's times. Boxes `{ x, y, w, h, radius, bg }` with `before` and `after` contents still work, for a shape with nothing laid out in it |
| `k.shapes(["circle", "square", "triangle", ...], { x, y, size, times, at, every, turn, colors, spin, box, labels, until })` | one shape that turns into the next (`times`: the second each shape comes, one a shape; or `at` and `every`), every turn smooth, its colour with it, turning `spin` degrees each time and landing upright: `circle`, `square`, `triangle`, `diamond`, `hexagon`, `star`, `flower`, `blob`; `box: true` a selection box with handles that turns with it, `labels: true` its name beside it ("02 / SQUARE"); in the middle of the frame unless `x`, `y` say otherwise |
| `k.icons(["search", "check", "heart", ...], { x, y, size, times, at, every, turn, color, stroke, plate, until })` | one line icon that draws itself into the next (a magnifier into a tick, a tick into a heart): any built-in icon into any other, the names `k.pill` takes; timed as `k.shapes` is; `plate: true` or a colour puts a rounded square under it, an app's icon; one name alone (`k.icons("arrow-right", { x, y, size, at })`) is that icon, popped in: never draw an icon as a path of your own |
| `k.points(["grid", "wave", "sphere", ...], { x, y, w, h, size, n, dot, color, accent, share, times, at, every, turn, spin, tilt, until })` | a cloud of dots that goes from form to form, dot by dot (`times`: the second each form comes, one a form; or `at` and `every`): `grid`, `wave` (the grid moving, seen from above), `sphere`, `torus`, `cube` (its edges), `ring`, `flower` (a sunflower's spiral of dots); the solid ones turn `spin` degrees a second; `accent` colours a `share` of the dots; `until` (needed) is when they go |
| `k.outro(logo, { url, line, at, from, logoW, color })` | the end of the film: the brand's logo (a handle of `p.add`) and its site under it, in the middle of the frame; `from` the card the scene was showing, which goes as the logo comes; one call, not a turn into an empty plate |
| `k.grade(looks)` | the look of the whole picture, over everything: film grain and a vignette by default; composed once, above the scenes, for the film's length: `p.compose(k.grade(), { at: 0, dur: TOTAL, name: "grade" })`. Looks: `"grain"`, `"vignette"`, `"aberration"`, `"bloom"`, `"light-leak"`, `"crt"`, `"glitch"`; one with its numbers is `{ grain: { amount: 0.12 } }`. Two quiet ones at most, and none when the film should look clean |
| `k.cursor(steps, { w, h, pointer, size, speed, from, leave, text })` | a pointer that travels and clicks: `steps` `[{ click: button }, { drag: slider }, { at, type: field, text }, { at, move: node }]`: aim at the node itself (a `k.pill`, a `k.check`, a `k.slider`, a card, a text, kept in a `const`), and the kit takes where the engine laid it out; a pressed button is clicked at its `press` and a slider dragged at its own times, so leave out `at` for them. A box `{ x, y, w, h }` or a point `[x, y]` still works for a place no node stands on. A `type` step clicks into the field and types its text there, a caret blinking in it, and the hand moves aside off the line; `w, h` the scene's size; `pointer` `"arrow"`, `"hand"` or `"finger"`; `from` where it comes in from (a point or a box; the lower right by default, and nearer by itself when the first step is too early to come from there); `leave` the second it fades out, after its last step. Put it last in the scene, over what it clicks, and make the click's result (a pill, a tick, the next card) start at that time |
| `k.width(text, size, weight)` | how wide a line is, measured from the font: check it against the frame before placing it |
| `k.fit(text, w, max)` | the largest size at which the line is no wider than `w`, `max` at most: `size: k.fit(line, W - 2 * PAD, 170)` for a headline, instead of a size guessed and tried |
| `beats(bpm, first)` | `b(n)`: the second of beat `n`, so everything lands on the music |

Options a row names and you leave out take the kit's values: `dur` how long
the entrance takes, `from` where it comes from (a side, or the scale a pop
grows from), `lift` the pixels a pop rises, `shadow` a colour, `track` the
letter spacing as a share of the size, `by` `"word"`, `"character"` or
`"line"`, `leading` and `stagger` the line height and the delay between the
lines of a `k.rise` of several lines. The table is the whole kit: there is no
need to read `lib/`.

An interface is laid out by the engine, never by hand: a card is `k.card`, its rows `k.item`, its buttons `k.pill`, a
status line `k.status`, a slider `k.slider`; its text takes the `ui-` roles (a title medium, its lines regular, its labels
muted) and `hug: true`. Every press (a button's, a box ticked) and every drag has the pointer on it where the layout put
it: aim the pointer at the node (`{ click: button }`), never at numbers, and it is. Refused too: a text out of
its card, two texts of one card on each other, a text on a button it is not in, a pill or a tooltip out of its card, and
a card far emptier at its foot than at its top, and a text a solid box is drawn over. A box that goes from state to
state (one card into the next, a status line opening into a card and back) is one `k.morph`, so no card's size or place
is ever written.

A text box is `size * 1.3` tall per line. Size a headline with `k.fit` and
break a long line with `"\n"`; the build names a line that runs off
the clear area, out of the card it stands in, or is too small, and, from the
built film's own frames, a text that cannot be read on its ground, words gone
before they can be read, two texts on each other and flashing.

## The moves

`import { fx } from "./lib/fx.js"; const x = fx(ctx, { w: W, h: H, accent, night })`.
The finish of type and the few moves that change the whole picture. A film
watched on one thing is carried by that thing and one camera;
a move that swaps the ground (`x.bar`, `x.toLine`, `x.open`, `x.iris`,
`x.dive`) is for a film whose one thing is the type itself, once or twice in
it, never between every two points. A helper that takes `children` takes an
array of nodes.

| Move | What it is |
| --- | --- |
| `x.whip(node, { at, from, axis, stretch, dur })` | a node that arrives fast from a side, smeared by its speed: every big word after the first |
| `x.bar({ at, dur, from, color })` | a bar of the accent that sweeps over the frame; end the scene when it covers the frame and start the next on that colour |
| `x.echo((color) => line, { y, gap, dur, ink, rows, drift, at })` | a word with rows of its faint echo above and below, sliding against each other; returns an array |
| `x.glitch(children, { bursts: [[from, to, amount]], at })` | a picture torn for a few frames: bands shoved, colours pulled apart |
| `x.iris([k.scene(...)], { x, y, dur })` | the next scene seen through a disc that grows from the point `x, y` until it is the whole frame: it wraps the scene that comes in, which is composed from the moment the iris opens, over the scene before it (`p.compose(x.iris([...], { x, y }), { at, dur })`) |
| `x.dive(children, { x, y, at, dur, to, blur })` | the camera dives into the point `x, y` until what is there fills the frame: put a box of the accent there (a full stop, a button, a dot) |
| `x.streaks({ x, y, at, dur })` | lines of speed out of a point, over a dive |
| `x.toLine({ at, dur, y, color, width, hold })` | a frame full of the accent collapsing into a thin line: the first node over the scene that follows a dive or a bar |
| `x.open({ at, dur, y, color })` | two covers that part from that line and uncover the scene; returns an array, spread it last |
| `x.chrome(children, { top, bottom, sweeps, cut, cutDur, at })` | white type turned to polished metal; `top` and `bottom` are the pixels of the letters' tops and feet; `sweeps`: times a light runs along it; `cut`: when it parts in two |
| `x.line({ at, y, color })` | the bright line that cuts, over a `chrome` with the same `cut` |
| `x.cut(children, { at, dur, mid })` | any picture parted in two along a line, its halves leaving up and down |
| `x.shatter(children, { at, dur, x, y, n })` | a picture that breaks into shards flying apart from a point: the end of a scene |
| `x.brackets({ x, y, w, h, at, size, color })` | corner brackets around a box: something measured, selected, stretched |
| `x.tilt(children, { yaw, pitch, dist, cx, cy }, { dur, rows })` | an interface looked at from the side by a camera that goes around it; each of the camera's values is `[from, to]` or `[[t, v], ...]`. With `rows: 2` the panel is two frames tall and the camera travels down it (`cy` 0 to -1): two interfaces with no cut between them |
| `x.dust()` | a dark ground with drifting dust, under chrome type |
| `x.dance(children, hits, { dur, amp, side })` | the picture shoved and tilted on the hits of the music; `hits`: `[{ t, s }]`, seconds in the scene and strength 0 to 1. Give it the strong hits only, never two in half a second: a move on every weak beat is a twitch |
| `x.stepped(hits, dur, from, to)` | keyframes of a value that goes from `from` to `to` in steps on the hits: `yaw` of `x.tilt` |

What is under a cut is placed before it: `[x.dust(), x.chrome(next, { at: cut }), x.chrome(word, { cut }), x.line({ at: cut })]`.
A dive ends its scene; the next begins with `x.toLine()` over it, or on the
accent as its ground.

## Raw nodes, when the kit has no piece

`const { frame, text, rect, path, media } = ctx;`

- `frame({ x, y, width, height, layout: "none", background, radius, clip, origin, at, animate, motion, reveal }, children)`:
  a box; children are placed by their own `x, y` inside it. `clip: true` cuts
  what leaves the box (a mask). `origin: "center"` scales and turns it around
  its middle.
- `text("words", { x, y, width, height, fontSize, color, align, lineHeight, letterSpacing, typography: { fontAssetId: font.id, axes: { wght: 600 } }, motion })`:
  always give `width` and `height`; the colour is `color`, never `fill`.
- `rect({ x, y, width, height, fill, radius, strokeColor, strokeWidth })`; a
  circle is a `rect` with `radius` half its size. `fill` is a colour or
  `{ kind: "linear", angle: 160, stops: [{ offset: 0, color: "#f0437f" }, { offset: 1, color: "#c40f68" }] }`.
- `path({ x, y, width, height, d, fill, stroke: { width, color, cap: "round" } })`:
  `d` in the box's own pixels with `M L H V C Q Z` only (no arcs). `morphTo: d2` with
  `animate: [{ property: "morphProgress", from: 0, to: 1, at, duration }]` turns it into any other outline.
- `media({ file: handle, x, y, width, height, fit: "cover" })`.

Animation is data on a node:

- `animate: [{ property, from, to, at, duration, easing }]` or with
  `keyframes: [{ at, value, easing }]`. Properties: `offsetX`, `offsetY`,
  `scale`, `scaleX`, `scaleY`, `rotation`, `opacity`. Easing: `house` (the
  default feel: fast then settling), `ease-in-out`, `ease-out`, `linear`,
  `hold`. Never `linear` for a move. A motion that goes on as long as the node
  lives (a wheel that turns, a thing that bobs) is a function of its seconds:
  `{ property: "rotation", value: (t) => t * 90, duration: DUR }`.
- `motion: { enter: { from: { y: 40, scale: 0.9 }, duration: 0.3, easing: { kind: "overshoot" } } }`
  on a frame: how it comes in. `exit: { to: { y: -40 }, duration: 0.2 }`: how
  it leaves at the end of its life.
- `reveal: { from: "left", duration: 0.3 }` on a frame: a wipe.
- `motion: { by: "word", from: { y: 120 }, duration: 0.5, overlap: 0.6 }` on a
  text: its words (or `character`, `line`) arrive one by one.
- `motionBlur: true` on something that travels far and fast.

## What goes wrong

- **Everything must fit its life**: a node lives from its `at` to the end of
  the box it is in, and what it does must end by then. The build
  names every one that does not, with by how much.
- A fade is not an entrance. Things rise, pop, slide, wipe or are typed.
- Write the film's words in the film's language as they are, through the kit
  (`k.T`, `k.rise`, `k.type`, `k.pill`): it sets the script of every text and
  lays out and wraps a line of two scripts (a Latin name in a Russian line).
  Your own `text()` is one script a text, with `typography.script` (`"Cyrl"`,
  `"Arab"`) for any but Latin.
- Nothing is drawn outside its parent's life or before its `at`: a blank
  scene means the children's `at` are past the scene's `dur`.
- The first frame is never empty: the one thing stands at `at: 0`, with
  something on it already.
- A keyframe's `at` counts from its node's own `at`, which counts from its
  parent's: keys at 3.15 on a node that comes at 0.95 play at 4.1 of the
  scene. Keep a scene's times on one clock (`const SLIDE_AT = 0.15`, and
  `t - SLIDE_AT` inside it) when one thing waits for another.
- What goes into another thing (tracks folding into a chat bubble, cards into
  a button) travels to that thing's place and lands in it there, and the next
  move starts as the last one lands: never a stretch where what left is gone
  and what comes has not begun.
- A node scales about its own box: its middle with `origin: "center"`, else
  its top-left corner. A row inside a frame as big as the whole editor
  narrows toward the editor's middle, not its own, and seems to stand still
  while its frame travels: give what moves and shrinks a frame of its own
  size.

## Pictures, footage, logos, fonts and sound

- Every file a film uses is in its folder and comes in by `p.add("assets/...")`. A picture or a video is placed with
  `k.picture(handle, { ..., fit: "cover" })` or `media`, a video and a sound are laid with `p.cut`. A video plays
  once from `from` and never holds its last frame: give it a box no longer than the clip.
- **A logo is its file, never a drawing of it**: an SVG or a PNG placed with `k.picture` (`fit: "contain"`,
  `radius: 0`). Never rebuild a logo from shapes or set a brand's name in a font as if it were its logo.
- An interface you have no picture of is rebuilt from boxes and text (`k.card`, `k.item`, `k.pill`), never
  invented in detail. Never invent prices, numbers or claims.
- Fonts: the folders of `bench/project/assets/fonts/` and `examples/assets/fonts/` hold Manrope, Rubik, Anton,
  Cairo (Arabic), Geist, Geist Mono, Bricolage Grotesque, Fraunces, Unbounded and Anybody, each a variable file with
  every script the family has and its measured widths in `fonts.json`, which `k.width`, `k.fit` and the runner's
  layout checks read. Another `.woff2` can be added with `p.add`; with no entry in `fonts.json` its widths are
  estimated, so leave more room around its lines. A display font that lacks a language's letters takes them from a
  second one: `kit(ctx, { font: display, fallback: [await p.add("assets/fonts/...")] })`.
- Sound: one file laid from the start (`p.cut(sound, { at: 0, dur: T })`), its tempo given to `beats` so the film
  lands on it. Ketara mixes nothing: bring a finished track.
