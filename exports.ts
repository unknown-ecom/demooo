import { placeInBox, type Placement } from "./chestMockupRenderer";
import { setPngDpi } from "./pngDpi";

async function toPng(c: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) throw new Error("Out of memory while exporting the PNG.");
  return new Uint8Array(await blob.arrayBuffer());
}

function canvas(width: number, height: number) {
  const c = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  return { c, ctx };
}

export async function whitePng(art: ImageBitmap) {
  const { c, ctx } = canvas(3000, 3000);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, 3000, 3000);
  const k = 2600 / Math.max(art.width, art.height);
  ctx.drawImage(art, (3000 - art.width * k) / 2, (3000 - art.height * k) / 2, art.width * k, art.height * k);
  return new Blob([await toPng(c)], { type: "image/png" });
}

export async function printPng(art: ImageBitmap, p: Placement) {
  const { c, ctx } = canvas(4500, 5400);
  const { dw, dh, cx, cy } = placeInBox(art, 4500, 5400, p);
  ctx.translate(cx, cy);
  ctx.rotate((p.rotation * Math.PI) / 180);
  ctx.drawImage(art, -dw / 2, -dh / 2, dw, dh);
  return new Blob([setPngDpi(await toPng(c))], { type: "image/png" });
}
