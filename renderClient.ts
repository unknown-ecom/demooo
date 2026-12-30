import type { Placement, Size } from "./chestMockupRenderer";
import type { Template } from "./templates";

export interface Rendered { png: Blob | null; thumb: Blob }

/** Promise wrapper around the render worker; restarts it if it dies (usually memory). */
export class RenderClient {
  private worker: Worker | null = null;
  private art: ImageBitmap | null = null;
  private seq = 0;
  private pending = new Map<number, { resolve: (r: Rendered) => void; reject: (e: Error) => void }>();

  setArt(art: ImageBitmap) {
    this.art = art;
    this.worker?.postMessage({ type: "art", art });
  }

  private start() {
    if (typeof OffscreenCanvas === "undefined") throw new Error("This browser is too old: OffscreenCanvas is required.");
    const w = new Worker(new URL("./mockup.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e) => {
      const { id, error, ...result } = e.data;
      const p = this.pending.get(id);
      this.pending.delete(id);
      if (error) p?.reject(new Error(error));
      else p?.resolve(result as Rendered);
    };
    w.onerror = () => {
      this.fail("The render worker stopped, most likely out of memory. Try the Square 2000 output size.");
    };
    if (this.art) w.postMessage({ type: "art", art: this.art });
    return w;
  }

  private fail(message: string) {
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) p.reject(new Error(message));
    this.pending.clear();
  }

  render(template: Template, placement: Placement, output: Size, opts: { thumb?: number; full?: boolean } = {}): Promise<Rendered> {
    return new Promise((resolve, reject) => {
      this.worker ??= this.start();
      const id = ++this.seq;
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ type: "render", id, job: { template, placement, output }, thumb: opts.thumb ?? 900, full: opts.full ?? true });
    });
  }

  dispose() {
    this.fail("Rendering cancelled.");
  }
}
