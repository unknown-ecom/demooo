import { renderMockup, type RenderInput } from "./chestMockupRenderer";

export type WorkerRequest =
  | { type: "art"; art: ImageBitmap }
  | { type: "render"; id: number; job: Omit<RenderInput, "art" | "photo">; thumb: number; full: boolean };

let art: ImageBitmap | null = null;
const photos = new Map<string, Promise<ImageBitmap>>();
let queue = Promise.resolve();

function loadPhoto(url: string) {
  let p = photos.get(url);
  if (!p) {
    p = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`Mockup photo not found: ${url}`);
      return createImageBitmap(await r.blob());
    });
    p.catch(() => photos.delete(url));
    photos.set(url, p);
  }
  return p;
}

async function render(msg: Extract<WorkerRequest, { type: "render" }>) {
  try {
    const { template } = msg.job;
    const photo = template.photo ? await loadPhoto(template.photo) : null;
    const canvas = renderMockup({ ...msg.job, art, photo });
    const png = msg.full ? await canvas.convertToBlob({ type: "image/png" }) : null;
    const k = Math.min(1, msg.thumb / Math.max(canvas.width, canvas.height));
    const small = new OffscreenCanvas(Math.round(canvas.width * k), Math.round(canvas.height * k));
    const ctx = small.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(canvas, 0, 0, small.width, small.height);
    const thumb = await small.convertToBlob({ type: "image/jpeg", quality: 0.92 });
    self.postMessage({ id: msg.id, png, thumb });
  } catch (e) {
    self.postMessage({ id: msg.id, error: e instanceof Error ? e.message : String(e) });
  }
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  if (msg.type === "art") art = msg.art;
  else queue = queue.then(() => render(msg)); // one at a time keeps memory bounded
};
