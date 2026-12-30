import { isPng, readHeader, setPngDpi } from "./pngDpi";

export const MAX_BYTES = 25 * 1024 * 1024;
export const MAX_SIDE = 12000;
export const MAX_PIXELS = 50_000_000;
const MIN_SIDE = 100;
const ALPHA_CUTOFF = 8;

export interface Design {
  fileName: string;
  width: number;
  height: number;
  trim: { x: number; y: number; width: number; height: number };
  /** Trimmed artwork, downscaled to at most 3000px for mockup rendering. */
  bitmap: ImageBitmap;
  printBlob: Blob; // original pixels + 300 DPI
  previewUrl: string;
  warnings: string[];
  dominantColors: string[];
}

export async function processUpload(file: File): Promise<Design> {
  if (file.size > MAX_BYTES) {
    throw new Error(`File is ${(file.size / 1048576).toFixed(1)} MB. The limit is 25 MB.`);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isPng(bytes)) throw new Error("Only PNG files are supported.");
  const { width, height, hasAlphaInfo } = readHeader(bytes);
  if (!hasAlphaInfo) throw new Error("This PNG has no alpha channel. Export it with a transparent background.");
  if (Math.min(width, height) < MIN_SIDE) throw new Error(`Image is ${width}×${height}. Each side needs at least ${MIN_SIDE}px.`);
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new Error(`Image is ${width}×${height}. The limit is ${MAX_SIDE}px per side and 50 megapixels.`);
  }

  let full: ImageBitmap;
  try {
    full = await createImageBitmap(file);
  } catch {
    throw new Error("The browser could not decode this PNG (corrupt file or out of memory).");
  }

  try {
    const { trim, transparentFound } = scanAlpha(full);
    if (!trim) throw new Error("This PNG is completely transparent.");
    if (!transparentFound) throw new Error("This PNG has no transparent pixels. Remove the background first.");

    const k = Math.min(1, 3000 / Math.max(trim.width, trim.height));
    const bitmap = await createImageBitmap(full, trim.x, trim.y, trim.width, trim.height, {
      resizeWidth: Math.max(1, Math.round(trim.width * k)),
      resizeHeight: Math.max(1, Math.round(trim.height * k)),
      resizeQuality: "high",
    });

    const warnings: string[] = [];
    const ratio = trim.width / trim.height;
    if (ratio > 3 || ratio < 1 / 3) warnings.push("Very elongated artwork: check its size on the chest.");
    if (Math.max(trim.width, trim.height) < 1500) warnings.push(`Artwork is small for print: ${(trim.width / 300).toFixed(1)}×${(trim.height / 300).toFixed(1)} in at 300 DPI.`);

    const { previewUrl, dominantColors } = await makePreview(bitmap);
    return {
      fileName: file.name, width, height, trim, bitmap, previewUrl, warnings, dominantColors,
      printBlob: new Blob([setPngDpi(bytes)], { type: "image/png" }),
    };
  } finally {
    full.close();
  }
}

/** Scans in horizontal strips so very large images don't need one huge ImageData. */
function scanAlpha(img: ImageBitmap) {
  const STRIP = 512;
  const canvas = new OffscreenCanvas(img.width, Math.min(STRIP, img.height));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Not enough memory to analyse this image.");
  let x0 = img.width, y0 = img.height, x1 = -1, y1 = -1;
  let transparentFound = false;
  for (let top = 0; top < img.height; top += STRIP) {
    const h = Math.min(STRIP, img.height - top);
    ctx.clearRect(0, 0, img.width, canvas.height);
    ctx.drawImage(img, 0, top, img.width, h, 0, 0, img.width, h);
    const d = ctx.getImageData(0, 0, img.width, h).data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < img.width; x++) {
        const a = d[(y * img.width + x) * 4 + 3];
        if (a < 250) transparentFound = true;
        if (a > ALPHA_CUTOFF) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (top + y < y0) y0 = top + y;
          if (top + y > y1) y1 = top + y;
        }
      }
    }
  }
  const trim = x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  return { trim, transparentFound };
}

async function makePreview(bitmap: ImageBitmap) {
  const k = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
  const c = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const buckets = new Map<string, number>();
  for (let i = 0; i < d.length; i += 16) {
    if (d[i + 3] < 128) continue;
    const name = colorName(d[i], d[i + 1], d[i + 2]);
    buckets.set(name, (buckets.get(name) ?? 0) + 1);
  }
  const dominantColors = [...buckets].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);
  const blob = await c.convertToBlob({ type: "image/png" });
  return { previewUrl: URL.createObjectURL(blob), dominantColors };
}

function colorName(r: number, g: number, b: number): string {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max < 50) return "black";
  if (min > 215) return "white";
  if (max - min < 25) return "gray";
  let h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
  h = (h * 60 + 360) % 360;
  if (h < 15 || h >= 340) return "red";
  if (h < 45) return max < 150 ? "brown" : "orange";
  if (h < 70) return "yellow";
  if (h < 165) return "green";
  if (h < 200) return "teal";
  if (h < 255) return "blue";
  if (h < 295) return "purple";
  return "pink";
}
