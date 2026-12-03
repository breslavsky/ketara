// Light in a film's file. The canvas paints sRGB at 8 bits, where white is as bright as a film gets. An HDR file
// (HLG, BT.2020, 10 bits) has room above that white, and the only light a film has to put there is its HDR video:
// a phone's HLG or PQ footage. So in an HDR render what is painted is placed at the reference white of BT.2408
// (203 nits of a 1000-nit HLG display, 75% of the signal), a video in HDR keeps its own light (it goes round the
// canvas, tenbit.mjs), and a video in SDR is placed as the painted picture is. In an SDR render an HDR video is
// tone-mapped, by the same map the harness makes its viewing copies with (core/media.py).
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export const HLG_TAGS = ["-color_primaries", "bt2020", "-color_trc", "arib-std-b67", "-colorspace", "bt2020nc", "-color_range", "tv"];
export const HLG_PARAMS = "setparams=colorspace=bt2020nc:color_primaries=bt2020:color_trc=arib-std-b67:range=tv";
/** HDR video as SDR: BT.709 by the Hable curve, the map of the harness's SDR copies. */
export const TONE_MAP = "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv";
/** PQ as HLG: through linear light, a 1000-nit display taken for both. */
export const PQ_TO_HLG = "zscale=t=linear:npl=1000,format=gbrpf32le,zscale=t=arib-std-b67:p=bt2020:m=bt2020nc:r=tv";

const REFERENCE_WHITE = 203 / 1000, GAMMA = 1.2;      // BT.2408 reference white on a 1000-nit HLG display, and that display's system gamma
const A = 0.17883277, B = 1 - 4 * A, C = 0.5 - A * Math.log(4 * A);
const srgbToLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const hlgOetf = (e) => (e <= 1 / 12 ? Math.sqrt(3 * e) : A * Math.log(12 * e - B) + C);
// BT.709 primaries in BT.2020's (BT.2087)
const TO_2020 = [[0.6274, 0.3293, 0.0433], [0.0691, 0.9195, 0.0114], [0.0164, 0.088, 0.8956]];

/** An sRGB colour (0 to 1 a channel, as the canvas has it) as HLG BT.2020 signal: its light on an SDR display
 *  scaled to the reference white, taken back through the HLG display's own rendering to scene light, encoded. */
export function srgbToHlg([r, g, b]) {
  const lin = [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
  const display = TO_2020.map(([x, y, z]) => Math.max(0, x * lin[0] + y * lin[1] + z * lin[2]) * REFERENCE_WHITE);
  const luminance = 0.2627 * display[0] + 0.678 * display[1] + 0.0593 * display[2];
  const back = luminance > 0 ? luminance ** ((1 - GAMMA) / GAMMA) : 0;
  return display.map((v) => Math.min(1, hlgOetf(v * back)));
}

/** That map as a .cube table for ffmpeg's lut3d, red changing fastest. */
export function hlgCube(size = 33) {
  const rows = [`TITLE "sRGB to HLG BT.2020 at the reference white"`, `LUT_3D_SIZE ${size}`];
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++)
    rows.push(srgbToHlg([r / (size - 1), g / (size - 1), b / (size - 1)]).map((v) => v.toFixed(6)).join(" "));
  return `${rows.join("\n")}\n`;
}

/** Painted RGBA (or an SDR video's picture) into the HLG signal, as Y'CbCr of BT.2020: the filters, without the
 *  pixel format they end in. */
export const paintedToHlg = (cube) => `format=rgba64le,lut3d=file=${cube}:interp=tetrahedral,scale=out_color_matrix=bt2020:out_range=tv`;

const kinds = new Map();
/** What light a video file is in: "hlg", "pq" or "sdr", by the transfer its stream is tagged with. */
export async function transferOf(file) {
  if (!kinds.has(file)) {
    kinds.set(file, (async () => {
      try {
        const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer", "-of", "csv=p=0", file]);
        return { "arib-std-b67": "hlg", smpte2084: "pq" }[stdout.trim().split(/[\s,]/)[0]] ?? "sdr";
      } catch {
        return "sdr";
      }
    })());
  }
  return kinds.get(file);
}
