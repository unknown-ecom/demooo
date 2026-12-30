/** Builds the promo video: frames are drawn on a canvas, then encoded with ffmpeg.wasm. */
export interface VideoOptions {
  format: "9:16" | "1:1";
  seconds: number;
  title: string;
  onProgress?: (fraction: number, stage: string) => void;
  signal?: AbortSignal;
}

export interface VideoResult { blob: Blob; extension: "mp4" | "webm" }

const FPS = 24;
const FADE = 0.3;

export const frameSize = (format: VideoOptions["format"]) =>
  format === "9:16" ? { width: 720, height: 1280 } : { width: 1080, height: 1080 };

function drawCaption(ctx: CanvasRenderingContext2D, title: string, w: number, h: number) {
  title = title.split(/[,|]/)[0].trim(); // the headline part of an SEO title
  if (!title) return;
  const size = Math.round(w * 0.045);
  ctx.font = `700 ${size}px "Plus Jakarta Sans Variable", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lines: string[] = [""];
  for (const word of title.split(/\s+/)) {
    const next = `${lines[lines.length - 1]} ${word}`.trim();
    if (ctx.measureText(next).width <= w * 0.82 || !lines[lines.length - 1]) lines[lines.length - 1] = next;
    else lines.push(word);
  }
  if (lines.length > 2) lines.splice(1, lines.length, `${lines[1]}…`);
  const lh = size * 1.35;
  const boxH = lines.length * lh + size;
  const top = h - boxH - h * 0.05;
  ctx.fillStyle = "rgba(255,253,248,0.93)";
  ctx.beginPath();
  ctx.roundRect(w * 0.05, top, w * 0.9, boxH, size * 0.7);
  ctx.fill();
  ctx.fillStyle = "#1A1822";
  lines.forEach((l, i) => ctx.fillText(l, w / 2, top + size / 2 + lh * (i + 0.5), w * 0.86));
}

function drawSlide(ctx: CanvasRenderingContext2D, img: ImageBitmap, index: number, t: number, w: number, h: number) {
  // Ken Burns: alternate zooming in and out, drifting a little.
  const zoom = 1 + 0.09 * (index % 2 ? 1 - t : t);
  const drift = (t - 0.5) * w * 0.025 * (index % 4 < 2 ? 1 : -1);
  const contain = Math.min(w / img.width, h / img.height);
  const cover = Math.max(w / img.width, h / img.height);
  // Fill the frame with a soft backdrop, keep the whole mockup on top.
  ctx.drawImage(img, 0, 0, img.width * 0.06, img.height * 0.06, 0, 0, w, h);
  const scale = Math.min(cover, contain * 1.12) * zoom;
  ctx.drawImage(img, (w - img.width * scale) / 2 + drift, (h - img.height * scale) / 2, img.width * scale, img.height * scale);
}

export function createFramePainter(images: ImageBitmap[], o: VideoOptions) {
  const { width, height } = frameSize(o.format);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  ctx.imageSmoothingQuality = "high";
  const slot = o.seconds / images.length;
  const fade = Math.min(FADE, slot * 0.45);
  const paint = (time: number) => {
    const i = Math.min(images.length - 1, Math.floor(time / slot));
    const local = time - i * slot;
    ctx.globalAlpha = 1;
    drawSlide(ctx, images[i], i, local / (slot + fade), width, height);
    if (i + 1 < images.length && local > slot - fade) {
      ctx.globalAlpha = (local - (slot - fade)) / fade;
      drawSlide(ctx, images[i + 1], i + 1, 0, width, height);
      ctx.globalAlpha = 1;
    }
    drawCaption(ctx, o.title, width, height);
  };
  return { canvas, paint };
}

const toBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Frame capture failed (out of memory?)."))), "image/jpeg", 0.9));

async function encodeWithFfmpeg(images: ImageBitmap[], o: VideoOptions): Promise<VideoResult> {
  const { FFmpeg } = await import("@ffmpeg/ffmpeg");
  const ffmpeg = new FFmpeg();
  const abort = () => ffmpeg.terminate();
  o.signal?.addEventListener("abort", abort);
  try {
    o.onProgress?.(0, "Loading video encoder");
    const base = `${location.origin}/ffmpeg`;
    await ffmpeg.load({ coreURL: `${base}/ffmpeg-core.js`, wasmURL: `${base}/ffmpeg-core.wasm` });
    const { canvas, paint } = createFramePainter(images, o);
    const frames = Math.round(o.seconds * FPS);
    for (let f = 0; f < frames; f++) {
      o.signal?.throwIfAborted();
      paint(f / FPS);
      const jpg = new Uint8Array(await (await toBlob(canvas)).arrayBuffer());
      await ffmpeg.writeFile(`f${String(f).padStart(4, "0")}.jpg`, jpg);
      if (f % 6 === 0) o.onProgress?.((f / frames) * 0.4, "Drawing frames");
    }
    ffmpeg.on("progress", ({ progress }) => o.onProgress?.(0.4 + Math.min(1, Math.max(0, progress)) * 0.6, "Encoding MP4"));
    const code = await ffmpeg.exec([
      "-framerate", String(FPS), "-i", "f%04d.jpg",
      "-vf", "scale=in_range=full:out_range=tv,format=yuv420p",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-movflags", "+faststart", "out.mp4",
    ]);
    if (code !== 0) throw new Error(`FFmpeg exited with code ${code}.`);
    const data = (await ffmpeg.readFile("out.mp4")) as Uint8Array<ArrayBuffer>;
    return { blob: new Blob([data], { type: "video/mp4" }), extension: "mp4" };
  } finally {
    o.signal?.removeEventListener("abort", abort);
    ffmpeg.terminate(); // frees the wasm heap and its virtual files
  }
}

/** Fallback when ffmpeg.wasm can't load: real-time capture with MediaRecorder. */
async function recordWithMediaRecorder(images: ImageBitmap[], o: VideoOptions): Promise<VideoResult> {
  if (typeof MediaRecorder === "undefined") throw new Error("This browser cannot create video.");
  const { canvas, paint } = createFramePainter(images, o);
  paint(0);
  const type = ["video/webm;codecs=vp9", "video/webm", "video/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error("This browser cannot create video.");
  const recorder = new MediaRecorder(canvas.captureStream(FPS), { mimeType: type, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  const done = new Promise<void>((res) => (recorder.onstop = () => res()));
  recorder.start();
  const start = performance.now();
  await new Promise<void>((res) => {
    const tick = () => {
      const t = (performance.now() - start) / 1000;
      paint(Math.min(t, o.seconds - 0.001));
      o.onProgress?.(Math.min(1, t / o.seconds), "Recording (keep this tab visible)");
      if (t < o.seconds && !o.signal?.aborted) requestAnimationFrame(tick);
      else res();
    };
    requestAnimationFrame(tick);
  });
  recorder.stop();
  await done;
  o.signal?.throwIfAborted();
  return { blob: new Blob(chunks, { type }), extension: type.includes("mp4") ? "mp4" : "webm" };
}

export async function buildPromoVideo(sources: Blob[], o: VideoOptions): Promise<VideoResult> {
  if (!sources.length) throw new Error("Select at least one mockup for the video.");
  const images = await Promise.all(sources.map((b) => createImageBitmap(b)));
  try {
    try {
      return await encodeWithFfmpeg(images, o);
    } catch (e) {
      if (o.signal?.aborted) throw e;
      console.warn("ffmpeg.wasm failed, falling back to MediaRecorder", e);
      return await recordWithMediaRecorder(images, o);
    }
  } finally {
    images.forEach((i) => i.close());
  }
}
