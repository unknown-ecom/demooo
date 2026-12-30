/** Draws the built-in garment templates. No DOM access, so it runs inside a Web Worker. */
import type { Template } from "./templates";

type Ctx = OffscreenCanvasRenderingContext2D;

export function context(c: OffscreenCanvas): Ctx {
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Out of memory: could not create a canvas. Try a smaller output size.");
  return ctx;
}

function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Right half of each outline; the left half is mirrored around x=500.
type Seg = [number, number] | [number, number, number, number] | [number, number, number, number, number, number];
interface Shape { start: [number, number]; segs: Seg[]; neck: [number, number] }

const SHAPES: Record<Template["kind"], Shape> = {
  torso: {
    start: [500, 215],
    neck: [500, 160],
    segs: [
      [545, 215, 575, 188, 588, 150],
      [640, 190, 720, 205, 765, 235],
      [830, 275, 865, 400, 895, 540],
      [858, 565, 805, 578, 772, 576],
      [755, 520, 735, 465, 712, 430],
      [705, 600, 668, 760, 692, 1020],
      [500, 1020],
    ],
  },
  flat: {
    start: [500, 188],
    neck: [500, 105],
    segs: [
      [555, 188, 592, 150, 600, 110],
      [750, 158],
      [805, 185, 866, 320, 900, 430],
      [784, 505],
      [736, 420],
      [738, 620, 735, 820, 748, 1020],
      [500, 1020],
    ],
  },
  hanger: {
    start: [500, 255],
    neck: [500, 215],
    segs: [
      [548, 255, 578, 235, 590, 205],
      [650, 235, 720, 250, 752, 290],
      [812, 360, 850, 640, 866, 885],
      [790, 900],
      [765, 700, 735, 520, 712, 440],
      [712, 915],
      [640, 925, 560, 925, 500, 925],
    ],
  },
};

const FLAT_LONG: Shape = { ...SHAPES.flat, segs: [[555, 188, 592, 150, 600, 110], [750, 158], [820, 190, 885, 600, 925, 880], [840, 900], [815, 720, 760, 470, 736, 360], [738, 620, 735, 820, 748, 1020], [500, 1020]] };

const THEMES: [RegExp, string, string, string][] = [
  [/wood|desk|table|oak/i, "#C89B6A", "#8A5F3B", "wood"],
  [/brick|urban|wall/i, "#A9533F", "#6E3228", "brick"],
  [/concrete|minimal|studio|stone/i, "#D4D2CF", "#9C9995", "plain"],
  [/christmas|xmas|holiday/i, "#2F5B43", "#14291F", "lights"],
];

function paintTheme(ctx: Ctx, text: string, seed: number) {
  const hue = [...text].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 0);
  const [, a, b, kind] = THEMES.find((x) => x[0].test(text)) ?? [null, `hsl(${hue} 35% 82%)`, `hsl(${hue} 30% 60%)`, "plain"];
  const rnd = random(seed * 977 + 5);
  const g = ctx.createRadialGradient(200 + rnd() * 600, 200 + rnd() * 300, 40, 500, 500, 850);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1000, 1000);
  ctx.fillStyle = dark(0.25);
  if (kind === "wood") for (let x = rnd() * 90; x < 1000; x += 125) ctx.fillRect(x, 0, 4, 1000);
  if (kind === "brick")
    for (let y = 0, r = 0; y < 1000; y += 62, r++) {
      ctx.fillRect(0, y, 1000, 6);
      for (let x = (r % 2) * 70; x < 1000; x += 140) ctx.fillRect(x, y, 6, 62);
    }
  for (let i = 0; i < (kind === "lights" ? 70 : 2500); i++) {
    ctx.fillStyle = kind === "lights" ? "rgba(255,205,110,0.55)" : i % 2 ? dark(0.07) : light(0.14);
    ctx.beginPath();
    ctx.arc(rnd() * 1000, rnd() * 1000, kind === "lights" ? 5 + rnd() * 16 : 1.5, 0, 7);
    ctx.fill();
  }
}

function outline(shape: Shape): Path2D {
  const p = new Path2D();
  p.moveTo(...shape.start);
  const points: [number, number][] = [shape.start];
  for (const s of shape.segs) {
    if (s.length === 2) p.lineTo(...s);
    else if (s.length === 4) p.quadraticCurveTo(...s);
    else p.bezierCurveTo(...s);
    points.push([s[s.length - 2], s[s.length - 1]]);
  }
  for (let i = shape.segs.length - 1; i >= 0; i--) {
    const s = shape.segs[i];
    const [ex, ey] = points[i];
    const m = (x: number) => 1000 - x;
    if (s.length === 2) p.lineTo(m(ex), ey);
    else if (s.length === 4) p.quadraticCurveTo(m(s[0]), s[1], m(ex), ey);
    else p.bezierCurveTo(m(s[2]), s[3], m(s[0]), s[1], m(ex), ey);
  }
  p.closePath();
  return p;
}

/** One horizontal or vertical box-blur pass over premultiplied RGBA. */
function blurPass(src: Float32Array, dst: Float32Array, n: number, r: number, vertical: boolean) {
  const step = vertical ? n * 4 : 4;
  const line = vertical ? 4 : n * 4;
  for (let j = 0; j < n; j++) {
    for (let c = 0; c < 4; c++) {
      const base = j * line + c;
      let sum = 0;
      for (let i = 0; i <= r; i++) sum += src[base + i * step];
      for (let i = 0; i < n; i++) {
        dst[base + i * step] = sum / (2 * r + 1);
        if (i + r + 1 < n) sum += src[base + (i + r + 1) * step];
        if (i - r >= 0) sum -= src[base + (i - r) * step];
      }
    }
  }
}

/** Strokes drawn small, gaussian-blurred by hand (ctx.filter isn't in every browser), scaled up. */
function softLayer(ctx: Ctx, draw: (c: Ctx) => void) {
  const n = 250;
  const small = new OffscreenCanvas(n, n);
  const c = context(small);
  c.scale(n / 1000, n / 1000);
  c.lineCap = "round";
  draw(c);
  const image = c.getImageData(0, 0, n, n);
  const d = image.data;
  let a: Float32Array = new Float32Array(d.length);
  let b: Float32Array = new Float32Array(d.length);
  for (let i = 0; i < d.length; i += 4) {
    for (let k = 0; k < 3; k++) a[i + k] = (d[i + k] * d[i + 3]) / 255;
    a[i + 3] = d[i + 3];
  }
  for (let pass = 0; pass < 3; pass++) {
    blurPass(a, b, n, 3, false);
    blurPass(b, a, n, 3, true);
  }
  for (let i = 0; i < d.length; i += 4) {
    for (let k = 0; k < 3; k++) d[i + k] = a[i + 3] ? (a[i + k] * 255) / a[i + 3] : 0;
    d[i + 3] = a[i + 3];
  }
  c.putImageData(image, 0, 0);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(small, 0, 0, 1000, 1000);
}

function stroke(c: Ctx, pts: number[], width: number, style: string) {
  c.strokeStyle = style;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  c.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
  c.stroke();
}

const dark = (a: number) => `rgba(12,8,24,${a})`;
const light = (a: number) => `rgba(255,252,246,${a})`;

const FOLDS: Record<Template["kind"], { pts: number[]; w: number; a: number; lit?: boolean }[]> = {
  torso: [
    { pts: [288, 430, 340, 470, 372, 548], w: 22, a: 0.2 },
    { pts: [712, 430, 660, 472, 622, 560], w: 22, a: 0.2 },
    { pts: [300, 450, 356, 455, 405, 500], w: 16, a: 0.24, lit: true },
    { pts: [315, 790, 420, 750, 505, 778], w: 26, a: 0.13 },
    { pts: [690, 850, 600, 800, 520, 842], w: 22, a: 0.14 },
    { pts: [325, 930, 430, 895, 560, 925], w: 24, a: 0.12 },
    { pts: [330, 815, 430, 778, 500, 800], w: 18, a: 0.2, lit: true },
    { pts: [360, 255, 420, 310, 500, 285], w: 40, a: 0.12, lit: true },
    { pts: [500, 470, 505, 600, 495, 700], w: 60, a: 0.06, lit: true },
  ],
  flat: [
    { pts: [258, 420, 320, 455, 338, 530], w: 16, a: 0.16 },
    { pts: [742, 420, 680, 462, 668, 545], w: 16, a: 0.16 },
    { pts: [285, 700, 400, 665, 470, 720], w: 20, a: 0.1 },
    { pts: [715, 815, 610, 770, 540, 810], w: 20, a: 0.11 },
    { pts: [290, 725, 390, 695, 455, 740], w: 14, a: 0.18, lit: true },
    { pts: [350, 220, 430, 265, 520, 245], w: 34, a: 0.1, lit: true },
  ],
  hanger: [
    { pts: [288, 440, 330, 520, 318, 640], w: 18, a: 0.18 },
    { pts: [712, 440, 670, 520, 682, 640], w: 18, a: 0.18 },
    { pts: [345, 800, 430, 765, 520, 805], w: 20, a: 0.12 },
    { pts: [420, 300, 455, 560, 430, 860], w: 40, a: 0.07 },
    { pts: [590, 300, 560, 540, 585, 860], w: 40, a: 0.1, lit: true },
  ],
};

function paintBackdrop(ctx: Ctx, tpl: Template) {
  if (tpl.scene?.trim()) return paintTheme(ctx, tpl.scene, tpl.index + (tpl.seed ?? 0) * 13);
  const g = ctx.createRadialGradient(420, 320, 60, 500, 500, 850);
  g.addColorStop(0, tpl.backdrop[0]);
  g.addColorStop(1, tpl.backdrop[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1000, 1000);
  const rnd = random(tpl.index * 97);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = i % 2 ? dark(0.035) : light(0.12);
    ctx.fillRect(rnd() * 1000, rnd() * 1000, 2, 2);
  }
}

function paintNeck(ctx: Ctx) {
  // Neck and throat only: the frame's top edge sits just below the chin.
  const g = ctx.createLinearGradient(400, 0, 600, 0);
  g.addColorStop(0, "#A8765C");
  g.addColorStop(0.35, "#C89478");
  g.addColorStop(0.65, "#C38E72");
  g.addColorStop(1, "#99684F");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(424, -5);
  ctx.bezierCurveTo(432, 70, 426, 120, 395, 170);
  ctx.lineTo(500, 250);
  ctx.lineTo(605, 170);
  ctx.bezierCurveTo(574, 120, 568, 70, 576, -5);
  ctx.fill();
  softLayer(ctx, (c) => {
    stroke(c, [420, 0, 500, 46, 580, 0], 44, dark(0.3));
    stroke(c, [412, 160, 500, 250, 588, 160], 26, dark(0.28));
  });
}

function paintArms(ctx: Ctx) {
  for (const side of [1, -1]) {
    ctx.save();
    ctx.translate(500, 0);
    ctx.scale(side, 1);
    const g = ctx.createLinearGradient(260, 0, 400, 0);
    g.addColorStop(0, "#BC886D");
    g.addColorStop(0.5, "#C99579");
    g.addColorStop(1, "#99684F");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(280, 530);
    ctx.bezierCurveTo(300, 700, 330, 860, 338, 1010);
    ctx.lineTo(392, 1010);
    ctx.bezierCurveTo(392, 850, 385, 690, 370, 535);
    ctx.fill();
    ctx.restore();
  }
}

function paintHanger(ctx: Ctx) {
  ctx.strokeStyle = "#8D8795";
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(500, 185);
  ctx.lineTo(500, 140);
  ctx.bezierCurveTo(560, 120, 545, 55, 500, 62);
  ctx.quadraticCurveTo(470, 68, 472, 95);
  ctx.stroke();
  ctx.strokeStyle = "#B98F62";
  ctx.lineWidth = 20;
  ctx.beginPath();
  ctx.moveTo(300, 275);
  ctx.quadraticCurveTo(500, 140, 700, 275);
  ctx.stroke();
}

export interface Painted {
  scene: OffscreenCanvas;
  /** Opaque where the garment is; artwork is clipped to it. */
  mask: OffscreenCanvas;
}

export function paintScene(tpl: Template, size: number): Painted {
  const scene = new OffscreenCanvas(size, size);
  const mask = new OffscreenCanvas(size, size);
  const ctx = context(scene);
  const mctx = context(mask);
  const k = size / 1000;
  ctx.scale(k, k);
  mctx.scale(k, k);

  const shape = tpl.kind === "flat" && tpl.garment && tpl.garment !== "tee" ? FLAT_LONG : SHAPES[tpl.kind];
  const path = outline(shape);
  mctx.fill(path);

  paintBackdrop(ctx, tpl);
  if (tpl.kind === "torso" && !tpl.ghost) {
    paintNeck(ctx);
    paintArms(ctx);
  }
  if (tpl.kind === "hanger") paintHanger(ctx);

  if (tpl.garment === "hoodie") {
    ctx.fillStyle = tpl.color;
    ctx.beginPath();
    ctx.ellipse(500, shape.start[1] - 40, 130, 105, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = dark(0.2);
    ctx.fill();
  }
  // Drop shadow, then the garment body.
  ctx.save();
  ctx.shadowColor = dark(tpl.kind === "torso" ? 0.25 : 0.34);
  ctx.shadowBlur = 36 * k;
  ctx.shadowOffsetY = 16 * k;
  ctx.fillStyle = tpl.color;
  ctx.fill(path);
  ctx.restore();

  // Shading is built on its own layer so it can be clipped to the garment.
  const shade = new OffscreenCanvas(size, size);
  const s = context(shade);
  s.scale(k, k);
  softLayer(s, (c) => {
    // Contour: darkened edges give the body volume.
    const pale = parseInt(tpl.color.slice(1, 3), 16) > 0xa0;
    c.strokeStyle = dark(tpl.kind === "torso" ? (pale ? 0.22 : 0.4) : pale ? 0.14 : 0.22);
    c.lineWidth = tpl.kind === "torso" ? 70 : 34;
    c.stroke(path);
    for (const f of FOLDS[tpl.kind]) stroke(c, f.pts, f.w * 1.15, f.lit ? light(f.a) : dark(f.a * (pale ? 0.8 : 1.1)));
    // Sleeve seams.
    for (const x of [1, -1]) stroke(c, [500 + x * 160, 215, 500 + x * 185, 320, 500 + x * 214, 432], 9, dark(0.22));
  });
  s.globalCompositeOperation = "destination-in";
  s.fill(path);
  ctx.drawImage(shade, 0, 0, 1000, 1000);

  // Knit texture / heather flecks.
  ctx.save();
  ctx.clip(path);
  const rnd = random(tpl.index * 131);
  const flecks = tpl.heather ? 26000 : 7000;
  for (let i = 0; i < flecks; i++) {
    ctx.fillStyle = i % 2 ? dark(tpl.heather ? 0.2 : 0.05) : light(tpl.heather ? 0.28 : 0.06);
    ctx.fillRect(rnd() * 1000, rnd() * 1000, 1.6, tpl.heather ? 4 : 1.6);
  }
  ctx.restore();

  // Collar rib and topstitching.
  const [, neckY] = shape.neck;
  const [sx, sy] = shape.start;
  const last = shape.segs[0] as number[];
  const [cx, cy] = [last[4], last[5]];
  const collar = () => {
    ctx.beginPath();
    ctx.moveTo(1000 - cx, cy);
    ctx.bezierCurveTo(1000 - last[2], last[3], 1000 - last[0], last[1], sx, sy);
    ctx.bezierCurveTo(last[0], last[1], last[2], last[3], cx, cy);
  };
  if (tpl.kind !== "torso" || tpl.ghost) {
    // Inside of the back neckline.
    collar();
    ctx.quadraticCurveTo(500, neckY, 1000 - cx, cy);
    ctx.fillStyle = tpl.color;
    ctx.fill();
    ctx.fillStyle = dark(0.28);
    ctx.fill();
  }
  ctx.lineCap = "round";
  collar();
  ctx.strokeStyle = tpl.trimColor ?? tpl.color;
  ctx.lineWidth = tpl.kind === "hanger" ? 24 : 18;
  ctx.stroke();
  ctx.strokeStyle = dark(0.14);
  ctx.lineWidth = 2;
  ctx.save();
  ctx.translate(0, tpl.kind === "hanger" ? 15 : 12);
  collar();
  ctx.stroke();
  ctx.restore();

  if (tpl.garment === "hoodie") {
    ctx.strokeStyle = dark(0.3);
    ctx.lineWidth = 4;
    ctx.stroke(new Path2D("M385 790H615L655 920H345Z"));
    for (const x of [-30, 30]) stroke(ctx, [500 + x, sy + 8, 500 + x * 1.2, sy + 50, 500 + x, sy + 95], 7, light(0.7));
  }
  if (tpl.trimColor) {
    for (const x of [1, -1]) {
      stroke(ctx, [500 + x * 390, 530, 500 + x * 335, 560, 500 + x * 276, 564], 16, tpl.trimColor);
    }
  }
  if (tpl.kind === "hanger") {
    ctx.fillStyle = dark(0.1);
    ctx.fillRect(288, 885, 424, 30);
    for (const x of [1, -1]) stroke(ctx, [500 + x * 366, 870, 500 + x * 328, 878, 500 + x * 290, 882], 24, dark(0.1));
  }
  return { scene, mask };
}
