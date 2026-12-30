/** Warps the artwork onto a template's chest and blends it with the fabric. Worker-safe. */
import { context, paintScene, type Painted } from "./garmentPainter";
import type { Point, Template } from "./templates";

export interface Placement {
  scale: number; // 1 = fills the print zone
  x: number; // offset as a fraction of zone width
  y: number; // offset as a fraction of zone height
  rotation: number; // degrees
}

export const DEFAULT_PLACEMENT: Placement = { scale: 0.92, x: 0, y: 0, rotation: 0 };

export interface Size { width: number; height: number }

/** Row-major 3×3 homography mapping the unit square onto a quad. */
export function squareToQuad(q: Point[]): number[] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den;
  const h = (dx1 * dy3 - dx3 * dy1) / den;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

export function invert3(m: number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
}

/**
 * How the square scene sits in the requested output. Near-square outputs crop the
 * scene's margins; extreme ratios keep the whole scene over a blurred backdrop, so the
 * frame never shows more of the body than the template does.
 */
export function layout(out: Size) {
  const ratio = out.width / out.height;
  const cover = ratio >= 0.75 && ratio <= 4 / 3;
  const size = Math.round(cover ? Math.max(out.width, out.height) : Math.min(out.width, out.height));
  return { size, cover, x: Math.round((out.width - size) / 2), y: Math.round((out.height - size) / 2) };
}

function downscale(src: ImageBitmap, targetMax: number): OffscreenCanvas {
  let w = src.width, h = src.height;
  let cur: ImageBitmap | OffscreenCanvas = src;
  const final = Math.min(1, targetMax / Math.max(w, h));
  const fw = Math.max(1, Math.round(src.width * final)), fh = Math.max(1, Math.round(src.height * final));
  // Halve in steps to avoid aliasing.
  while (w / 2 > fw) {
    w = Math.round(w / 2);
    h = Math.max(1, Math.round(h / 2));
    const step: OffscreenCanvas = new OffscreenCanvas(w, h);
    context(step).drawImage(cur, 0, 0, w, h);
    cur = step;
  }
  const out = new OffscreenCanvas(fw, fh);
  const ctx = context(out);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(cur, 0, 0, fw, fh);
  return out;
}

function photoScene(photo: ImageBitmap, size: number): Painted {
  const scene = new OffscreenCanvas(size, size);
  const k = Math.max(size / photo.width, size / photo.height);
  context(scene).drawImage(photo, (size - photo.width * k) / 2, (size - photo.height * k) / 2, photo.width * k, photo.height * k);
  const mask = new OffscreenCanvas(size, size);
  const m = context(mask);
  m.fillRect(0, 0, size, size);
  return { scene, mask };
}

/** Summed-area table, used to smooth the luminance that drives wrinkle displacement. */
function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += src[y * w + x];
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      out[y * w + x] =
        (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) /
        ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/** Sizes and positions art so its rotated bounds never leave the chest box. */
export function placeInBox(art: Size, boxW: number, boxH: number, p: Placement) {
  const rad = (p.rotation * Math.PI) / 180, c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
  const base = Math.min(boxW / art.width, boxH / art.height);
  const fit = Math.min(base * p.scale, boxW / (art.width * c + art.height * s), boxH / (art.width * s + art.height * c));
  const dw = art.width * fit, dh = art.height * fit;
  const ex = (dw * c + dh * s) / 2, ey = (dw * s + dh * c) / 2;
  const within = (v: number, e: number, max: number) => Math.max(e, Math.min(max - e, v));
  // Chest prints hang from the top of the zone rather than floating in its middle.
  const top = Math.min(boxH / 2, (art.height * base) / 2 + boxH * 0.06);
  return { dw, dh, cx: within(boxW / 2 + p.x * boxW, ex, boxW), cy: within(top + p.y * boxH, ey, boxH) };
}

function applyArtwork(painted: Painted, tpl: Template, art: ImageBitmap, p: Placement) {
  const { scene, mask } = painted;
  const size = scene.width;
  const k = size / 1000;
  const q = tpl.quad.map(([x, y]) => [x * k, y * k] as Point);
  const boxW = (Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) + Math.hypot(q[2][0] - q[3][0], q[2][1] - q[3][1])) / 2;
  const boxH = (Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]) + Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1])) / 2;

  const rad = (p.rotation * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  const { dw, dh, cx, cy } = placeInBox(art, boxW, boxH, p);

  const src = downscale(art, Math.max(2, Math.ceil(Math.max(dw, dh) * 1.15)));
  const sw = src.width, sh = src.height;
  const sd = context(src).getImageData(0, 0, sw, sh).data;

  // Bounding box of the warped artwork in scene pixels.
  const H = squareToQuad(q), Hi = invert3(H);
  const theta = tpl.curve;
  let minX = size, minY = size, maxX = 0, maxY = 0;
  for (let i = 0; i <= 8; i++) {
    for (let j = 0; j <= 8; j++) {
      const lx = (i / 8 - 0.5) * dw, ly = (j / 8 - 0.5) * dh;
      let u = (cx + lx * cos - ly * sin) / boxW;
      const v = (cy + lx * sin + ly * cos) / boxH;
      if (theta) {
        const a = Math.max(-1.55, Math.min(1.55, (u - 0.5) * 2 * theta));
        u = 0.5 + Math.sin(a) / (2 * Math.sin(theta));
      }
      const w = H[6] * u + H[7] * v + 1;
      const px = (H[0] * u + H[1] * v + H[2]) / w, py = (H[3] * u + H[4] * v + H[5]) / w;
      minX = Math.min(minX, px); maxX = Math.max(maxX, px);
      minY = Math.min(minY, py); maxY = Math.max(maxY, py);
    }
  }
  const pad = Math.ceil(12 * k);
  minX = Math.max(0, Math.floor(minX) - pad); minY = Math.max(0, Math.floor(minY) - pad);
  maxX = Math.min(size, Math.ceil(maxX) + pad); maxY = Math.min(size, Math.ceil(maxY) + pad);
  const w = maxX - minX, h = maxY - minY;
  if (w <= 0 || h <= 0) return;

  const ctx = context(scene);
  const image = ctx.getImageData(minX, minY, w, h);
  const d = image.data;
  const md = context(mask).getImageData(minX, minY, w, h).data;

  const lum = new Float32Array(w * h);
  const hist = new Uint32Array(256);
  for (let i = 0; i < w * h; i++) {
    lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    if (md[i * 4 + 3] > 200) hist[lum[i] | 0]++;
  }
  // Median fabric brightness: the artwork is shaded relative to it.
  let total = 0, seen = 0, ref = 128;
  for (const n of hist) total += n;
  for (let i = 0; i < 256; i++) {
    seen += hist[i];
    if (seen >= total / 2) { ref = i; break; }
  }
  const soft = boxBlur(lum, w, h, Math.max(1, Math.round(5 * k)));
  const gap = Math.max(1, Math.round(4 * k));
  const displace = (90 * k) / (ref + 90);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const cover = md[i * 4 + 3] / 255;
      if (!cover) continue;
      // Wrinkles nudge the sampling position along the luminance gradient.
      const gx = soft[y * w + Math.min(w - 1, x + gap)] - soft[y * w + Math.max(0, x - gap)];
      const gy = soft[Math.min(h - 1, y + gap) * w + x] - soft[Math.max(0, y - gap) * w + x];
      const px = minX + x + 0.5 + Math.max(-14, Math.min(14, gx)) * displace * 0.35;
      const py = minY + y + 0.5 + Math.max(-14, Math.min(14, gy)) * displace * 0.35;

      const den = Hi[6] * px + Hi[7] * py + Hi[8];
      let u = (Hi[0] * px + Hi[1] * py + Hi[2]) / den;
      const v = (Hi[3] * px + Hi[4] * py + Hi[5]) / den;
      if (theta) {
        const s = (u - 0.5) * 2 * Math.sin(theta);
        if (s <= -1 || s >= 1) continue;
        u = 0.5 + Math.asin(s) / (2 * theta);
      }
      const rx = u * boxW - cx, ry = v * boxH - cy;
      const tx = ((rx * cos + ry * sin) / dw + 0.5) * sw - 0.5;
      const ty = ((-rx * sin + ry * cos) / dh + 0.5) * sh - 0.5;
      if (tx <= -1 || ty <= -1 || tx >= sw || ty >= sh) continue;

      // Bilinear sample with premultiplied alpha.
      const x0 = Math.floor(tx), y0 = Math.floor(ty), fx = tx - x0, fy = ty - y0;
      let r = 0, g = 0, b = 0, a = 0;
      for (let n = 0; n < 4; n++) {
        const xx = x0 + (n & 1), yy = y0 + (n >> 1);
        if (xx < 0 || yy < 0 || xx >= sw || yy >= sh) continue;
        const o = (yy * sw + xx) * 4;
        const wa = (n & 1 ? fx : 1 - fx) * (n >> 1 ? fy : 1 - fy) * (sd[o + 3] / 255);
        r += sd[o] * wa; g += sd[o + 1] * wa; b += sd[o + 2] * wa; a += wa;
      }
      if (a <= 0.003) continue;
      r /= a; g /= a; b /= a;

      // Multiply in the shadows, soft lift in the highlights.
      const m = Math.max(0.45, Math.min(1.4, 1 + ((lum[i] - ref) / (ref + 60)) * 0.95));
      const lift = m > 1 ? (m - 1) * 0.6 : 0;
      const ink = m > 1 ? 1 : m;
      const alpha = a * cover * 0.96;
      const o = i * 4;
      for (let c = 0; c < 3; c++) {
        const col = (c === 0 ? r : c === 1 ? g : b) * ink;
        d[o + c] = d[o + c] * (1 - alpha) + (col + (255 - col) * lift) * alpha;
      }
    }
  }
  ctx.putImageData(image, minX, minY);
}

export interface RenderInput {
  template: Template;
  art: ImageBitmap | null;
  placement: Placement;
  output: Size;
  photo?: ImageBitmap | null;
}

export function renderMockup({ template, art, placement, output, photo }: RenderInput): OffscreenCanvas {
  const { size, cover, x, y } = layout(output);
  const painted = photo ? photoScene(photo, size) : paintScene(template, size);
  if (art) applyArtwork(painted, template, art, placement);
  if (size === output.width && size === output.height) return painted.scene;

  const out = new OffscreenCanvas(output.width, output.height);
  const ctx = context(out);
  ctx.imageSmoothingQuality = "high";
  if (!cover) {
    const tiny = new OffscreenCanvas(24, 24);
    context(tiny).drawImage(painted.scene, 0, 0, 24, 24);
    const big = Math.max(output.width, output.height);
    ctx.drawImage(tiny, (output.width - big) / 2, (output.height - big) / 2, big, big);
  }
  ctx.drawImage(painted.scene, x, y);
  return out;
}
