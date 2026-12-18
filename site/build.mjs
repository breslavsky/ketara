// Builds the site (GitHub Pages) from the examples: every examples/<id>/ with a meta.json is a card, its film.js
// the script shown beside it. The rendered files come from a folder given by --media (<id>.mp4, or <id>-<film>.mp4
// for an example of several films); they are copied with a poster each. The output is site/dist/.
//
//   node site/build.mjs --media <folder of renders>
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..");
const args = process.argv.slice(2), media = args[args.indexOf("--media") + 1];
if (!args.includes("--media") || !media) { console.error("usage: node site/build.mjs --media <folder of renders>"); process.exit(2); }
const dist = path.join(here, "dist");
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, "media"), { recursive: true });
fs.mkdirSync(path.join(dist, "fonts"), { recursive: true });
for (const f of ["bricolage-grotesque", "geist", "geist-mono"])
  fs.copyFileSync(path.join(root, "examples/assets/fonts", f, `${f}-all-normal.woff2`), path.join(dist, "fonts", `${f}.woff2`));
fs.copyFileSync(path.join(here, "style.css"), path.join(dist, "style.css"));
fs.copyFileSync(path.join(here, "site.js"), path.join(dist, "site.js"));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// a small highlighter for the scripts, one pass: comments, strings, the kit's calls, words, numbers
const TOKEN = /(\/\/.*$)|("[^"]*"|`[^`]*`)|\b((?:k|u|x|m)\.[a-zA-Z]+)|\b(const|await|export|default|async|return|import|from)\b|(?<![\w#.])(\d+(?:\.\d+)?)(?!\w)/gm;
const hl = (code) => code.replace(TOKEN, (all, c, str, kit, word, num) => {
  const cls = c ? "c" : str ? "s" : kit ? "k" : word ? "w" : "n";
  return `\u0000${cls}\u0001${all}\u0002`;
}).split(/(\u0000[a-z]\u0001[^\u0002]*\u0002)/).map((piece) => piece.startsWith("\u0000")
  ? `<i class="${piece[1]}">${esc(piece.slice(3, -1))}</i>` : esc(piece)).join("");

const copy = (from, to, poster) => {
  fs.copyFileSync(from, path.join(dist, "media", to));
  const out = path.join(dist, "media", to.replace(/\.mp4$/, ".jpg"));
  spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-ss", String(poster), "-i", from, "-frames:v", "1", "-q:v", "3", out]);
};

const examples = fs.readdirSync(path.join(root, "examples")).filter((id) => fs.existsSync(path.join(root, "examples", id, "meta.json")))
  .map((id) => ({ id, ...JSON.parse(fs.readFileSync(path.join(root, "examples", id, "meta.json"), "utf8")),
    script: fs.readFileSync(path.join(root, "examples", id, "film.js"), "utf8") }));
const order = ["launch", "wrapped", "co2"];
examples.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
for (const e of examples) {
  e.files = (e.films || [null]).map((f) => (f ? `${e.id}-${f}.mp4` : `${e.id}.mp4`));
  for (const f of e.files) copy(path.join(media, f), f, e.poster);
}

// the showreel: the page opens on it, with its sound and the player's own controls
fs.copyFileSync(path.join(media, "reel.mp4"), path.join(dist, "media", "reel.mp4"));
fs.copyFileSync(path.join(media, "reel.jpg"), path.join(dist, "media", "reel.jpg"));

const video = (file, cls = "") => `<video class="${cls}" src="media/${file}" poster="media/${file.replace(/\.mp4$/, ".jpg")}" muted loop playsinline preload="none"></video>`;
const hero = examples.find((e) => e.id === "launch");
const lines = hero.script.split("\n"), from = lines.findIndex((l) => l.includes("const done")), to = lines.findIndex((l) => l.includes('name: "today"'));
const excerpt = lines.slice(from, to + 1).map((l) => l.replace(/^ {2}/, "")).join("\n");

const card = (e) => `
  <article class="card card-${e.ratio.replace(":", "x")}" id="${e.id}">
    <div class="frames">${e.files.map((f) => video(f, "play")).join("")}</div>
    <div class="about">
      <p class="kind">${esc(e.kind)}</p>
      <p class="brief">“${esc(e.brief)}”</p>
      <dl>
        <div><dt>frame</dt><dd>${e.ratio} · ${e.size} · ${e.seconds} s</dd></div>
        <div><dt>rendered in</dt><dd><b>${e.render.toFixed(1)} s</b>${e.films ? " a film" : ""}</dd></div>
        <div><dt>review</dt><dd>${e.review} findings</dd></div>
      </dl>
      <p class="pieces">${e.pieces.map((p) => `<code>${p}</code>`).join(" ")}</p>
      <a class="script" href="https://github.com/breslavsky/ketara/blob/main/examples/${e.id}/film.js">the script →</a>
    </div>
  </article>`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ketara · motion graphics as one script</title>
<meta name="description" content="An open motion-graphics engine: a film is one script of native nodes, drawn by Skia from Node, no browser.">
<link rel="stylesheet" href="style.css">
</head>
<body>
<header class="bar">
  <a class="logo" href="./">ketara</a>
  <nav><a href="#reel">Showreel</a><a href="#examples">Examples</a><a href="#compare">Compared</a><a href="#agents">Agents</a><a href="#how">How it works</a><a href="#same">Same pixels</a><a href="https://github.com/breslavsky/ketara">GitHub</a></nav>
</header>

<main>
<section class="reel" id="reel">
  <video src="media/reel.mp4" poster="media/reel.jpg" controls playsinline preload="metadata"></video>
  <p class="reel-about">The showreel: 73 seconds cut on the hits of its track, footage, shaders, chrome type and 3D. Every frame drawn by Ketara from <a href="https://github.com/breslavsky/ketara/blob/main/examples/reel/film.js">one script</a>.</p>
</section>

<section class="hero">
  <div class="pitch">
    <p class="tag">Open source · MIT</p>
    <h1><span>Motion graphics,</span><span class="hot">written as one script.</span></h1>
    <p class="lede">Type, interfaces, charts and footage as native nodes with their timing as data. Ketara draws every frame with Skia from Node: no browser, no page, the same pixels on every Mac.</p>
    <div class="install"><code>git clone https://github.com/breslavsky/ketara && cd ketara/engine && npm ci</code></div>
    <p class="links"><a class="button" href="https://github.com/breslavsky/ketara#run-it">Run your first film</a><a href="#examples">See the examples</a></p>
  </div>
  <figure class="pair">
    <div class="code"><p class="file">examples/launch/film.js <span>excerpt</span></p><pre>${hl(excerpt)}</pre></div>
    <div class="shot">${video(hero.files[0], "play hero-video")}</div>
    <figcaption><b>${hero.render.toFixed(1)} s</b> to render these ${hero.seconds} seconds at ${hero.size}, on an Apple M4 Pro's CPU.</figcaption>
  </figure>
</section>

<section class="section" id="examples">
  <h2>Written by hand,<br>with the kit.</h2>
  <p class="sub">Each film is one <code>film.js</code> composed from the kit's pieces, its scenes laid on the beats of a track. The brief in a sentence, the film, and what it took.</p>
  ${examples.map(card).join("")}
</section>

<section class="section" id="how">
  <h2>A script in,<br>a film out.</h2>
  <ol class="steps">
    <li><b>build</b><span>The script runs once and declares scenes: trees of frames, text, shapes, paths, pictures and video, with their animation as data.</span></li>
    <li><b>check</b><span>The runner measures what the layout placed: a pointer aims at the button itself, and a text out of its card is refused with what to change.</span></li>
    <li><b>review</b><span>The built film's frames are read for text nobody can read, texts on each other and flashing.</span></li>
    <li><b>render</b><span>Every frame drawn by Skia, encoded by ffmpeg: H.264, HEVC at 10 bits, or HDR.</span></li>
  </ol>
</section>

<section class="section" id="compare">
  <h2>No browser<br>in the loop.</h2>
  <p class="sub">Remotion and HyperFrames draw each frame in a headless Chrome. Ketara draws it with Skia from Node.</p>
  <div class="table"><table>
    <tr><th></th><th>Ketara</th><th>HyperFrames</th><th>Remotion</th></tr>
    <tr><td>A film is</td><td>one script of native nodes, timing as data</td><td>an HTML page with CSS and GSAP</td><td>React components</td></tr>
    <tr><td>Frames drawn by</td><td>Skia, from Node</td><td>headless Chrome</td><td>headless Chrome</td></tr>
    <tr><td>Checked before the render</td><td>text out of the frame or its card, motion past its life, a click beside its button; every frame read for unreadable text</td><td>a check of the page</td><td>TypeScript's types</td></tr>
    <tr><td>Shows</td><td>its own nodes, video, GLSL shaders</td><td>anything a page can</td><td>anything a page can</td></tr>
    <tr><td>Licence</td><td>MIT</td><td>Apache-2.0</td><td>free up to three people, paid beyond</td></tr>
    <tr class="race"><td>10 s at 1080p, M4 Pro</td><td><b>3.8 s · 1.6 GB</b></td><td>10.9 s · 4.0 GB</td><td>not measured</td></tr>
  </table></div>
  <p class="sub">The last row is <a href="https://github.com/breslavsky/ketara/tree/main/docs/race">the race</a>: the same film written for each, three rounds, its files and commands. A film made of web things (a page's own DOM, a library that draws in a canvas) belongs to a browser engine.</p>
</section>

<section class="section" id="agents">
  <h2>Made for agents.</h2>
  <p class="sub">An agent installs it, writes the film and mends what the runner refuses, all from a shell: <a href="https://github.com/breslavsky/ketara/blob/main/AGENTS.md">AGENTS.md</a> says how, <a href="https://github.com/breslavsky/ketara/blob/main/docs/KIT.md">docs/KIT.md</a> is everything a film is made of, and <a href="https://github.com/breslavsky/ketara/tree/main/skills/ketara">a skill</a> brings both into Claude Code. For a model: <a href="llms.txt">llms.txt</a>.</p>
</section>

<section class="section" id="same">
  <h2>The same pixels,<br>every time.</h2>
  <p class="sub">A bench of 41 films and 153 small cases holds the engine. On an Apple silicon Mac a fresh clone equals the reference to the byte of every document and the pixel of every frame.</p>
</section>
</main>

<footer class="foot"><span>ketara</span><a href="https://github.com/breslavsky/ketara">github.com/breslavsky/ketara</a></footer>
<script src="site.js"></script>
</body>
</html>`;
fs.writeFileSync(path.join(dist, "index.html"), html);
fs.copyFileSync(path.join(here, "llms.txt"), path.join(dist, "llms.txt"));
console.log(`site/dist: ${examples.length} examples, ${examples.reduce((n, e) => n + e.files.length, 0)} films`);
