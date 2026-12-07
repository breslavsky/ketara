// What the machine's ffmpeg takes, asked of it once: the engine runs on whatever ffmpeg a machine has.
import { spawnSync } from "node:child_process";

let queue = null;

/** `-thread_queue_size n` for the input that follows, when this ffmpeg takes it there: it bounds how many raw frames
 * wait in memory (4 of a 4K frame instead of the default 8), and ffmpeg 9.1 keeps the option for outputs alone and
 * refuses the whole call that puts it before an input. Without it the input is read the same, only less bounded. */
export function inputQueue(n) {
  if (queue === null) {
    const tried = spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-f", "s16le", "-ar", "8000", "-ac", "1", "-thread_queue_size", "4", "-i", "pipe:0", "-f", "null", "-"],
      { input: Buffer.alloc(0), stdio: ["pipe", "ignore", "ignore"], timeout: 15000 });
    queue = tried.status === 0;
  }
  return queue ? ["-thread_queue_size", String(n)] : [];
}
