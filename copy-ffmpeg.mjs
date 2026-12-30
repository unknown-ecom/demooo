// Self-host the ffmpeg.wasm core so video rendering needs no CDN at runtime.
import { cpSync, mkdirSync, existsSync } from "node:fs";

const from = "node_modules/@ffmpeg/core/dist/esm";
const to = "public/ffmpeg";
if (existsSync(from)) {
  mkdirSync(to, { recursive: true });
  for (const f of ["ffmpeg-core.js", "ffmpeg-core.wasm"]) cpSync(`${from}/${f}`, `${to}/${f}`);
}
