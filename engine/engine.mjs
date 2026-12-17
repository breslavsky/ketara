// The launcher of Ketara, the engine: `build <script>` builds a film script into its project; `render <project>
// --out <file> [--workers N] [--shards N] [--quality draft|final] [--range a:b] [--bitrate N] [--scale 2] [--depth 10
// [--codec hevc|av1] [--lossless] [--hdr hlg] [--accel gpu]]` renders a built
// project to a file, saying how far it is on stderr; `window` is what a render starts for each of its parts;
// `review <project> [--step 0.1] [--workers N]` looks at a built film's frames and prints what a viewer would trip
// over; `review-window` is what it starts for each of its parts.
const [command, target, ...rest] = process.argv.slice(2);
const named = {};
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith("--")) named[rest[i].slice(2)] = rest[i + 1] !== undefined && !rest[i + 1].startsWith("--") ? rest[++i] : "true";
const whole = (name) => (named[name] === undefined ? undefined : Number(named[name]));

try {
  if (command === "build" && target) {
    const { build } = await import("./src/build.mjs");
    await build(target);
  } else if (command === "render" && target) {
    const { renderProject } = await import("./src/render.mjs");
    if (named.workers !== undefined && named.concurrency !== undefined) throw new Error("choose --workers or --concurrency, not both");
    const range = named.range === undefined ? undefined : named.range.split(":").map(Number);
    if (range && (range.length !== 2 || range.some((value) => !Number.isFinite(value)) || !(range[1] > range[0]))) throw new Error(`--range must be start:end in seconds, got "${named.range}"`);
    console.log(JSON.stringify(await renderProject(target, { out: named.out ?? "renders/out.mp4", quality: named.quality === "draft" ? "draft" : "final", range: range && { start: range[0], end: range[1] },
      workers: whole("workers") ?? whole("concurrency"), shards: whole("shards"), depth: whole("depth"), lossless: named.lossless === "true", bitrate: whole("bitrate"),
      accel: named.accel, codec: named.codec, hdr: named.hdr, scale: named.scale === undefined ? undefined : Number(named.scale),
      onProgress: (line) => console.error(line) }), null, 2));
  } else if (command === "window" && target) {
    const { renderWindow } = await import("./src/render.mjs");
    const first = Number(named.first), end = Number(named.end);
    if (!named.out || !Number.isInteger(first) || first < 0 || !Number.isInteger(end) || end <= first) throw new Error("window <dir> --first N --end N --out part.mp4");
    await renderWindow({ dir: target, out: named.out, first, end, draft: named.quality === "draft", threads: whole("threads"), bitrate: whole("bitrate"),
      depth: whole("depth") ?? 8, codec: named.codec ?? "hevc", lossless: named.lossless === "true", hw: named.hw ?? null, hdr: named.hdr ?? null, scale: whole("scale") ?? 1, onProgress: (line) => console.error(`[node] ${line}`) });
  } else if (command === "review" && target) {
    const { reviewProject } = await import("./src/render.mjs");
    console.log(JSON.stringify(await reviewProject(target, { step: whole("step"), workers: whole("workers") }), null, 2));
  } else if (command === "review-window" && target) {
    const { reviewWindow } = await import("./src/render.mjs");
    const measured = JSON.stringify(await reviewWindow(target, { first: Number(named.first), end: Number(named.end), step: whole("step") }));
    await new Promise((written) => process.stdout.write(measured, written));      // all of it, before the process ends
  } else throw new Error("usage: engine.mjs build <script> | render <project> --out <file> | review <project>");
  process.exit(0);
} catch (error) {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
