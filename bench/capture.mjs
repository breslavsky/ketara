// The bench's wrapper around the harness's wrapper (tools/film.mjs, here ./__harness__.mjs): the film is built
// exactly as a worker builds it, and the document the engine holds at the end, `project.read()`, is written to
// the file named in PURE_MOTION_BENCH_READ. That document is the contract an engine is held to.
import fs from "node:fs";
import wrapper from "./__harness__.mjs";

export default async (ctx) => {
  let last = null;   // the wrapper may build a film up to three times: the last project is the film
  await wrapper({ ...ctx, project: async (options) => (last = await ctx.project(options)) });
  if (last) fs.writeFileSync(process.env.PURE_MOTION_BENCH_READ, JSON.stringify(await last.read()));
};
