import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { crc32, readChunks, readHeader, readPhys, setPngDpi } from "../lib/pngDpi";
import { invert3, layout, squareToQuad } from "../lib/chestMockupRenderer";
import { fallbackMetadata } from "../lib/metadata";

function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(w: number, h: number, extra: Buffer[] = []) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return new Uint8Array(Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), ...extra,
    chunk("IDAT", deflateSync(Buffer.alloc((w * 4 + 1) * h))), chunk("IEND", Buffer.alloc(0)),
  ]));
}

test("adds a 300 DPI pHYs chunk without touching pixel data or size", () => {
  const src = png(7, 5);
  const out = setPngDpi(src);
  assert.deepEqual(readPhys(out), { x: 11811, y: 11811, unit: 1 });
  assert.equal(out.length, src.length + 21);
  assert.deepEqual(readHeader(out), readHeader(src));
  const idat = (b: Uint8Array) => Buffer.from(readChunks(b).find((c) => c.type === "IDAT")!.data);
  assert.deepEqual(idat(out), idat(src));
});

test("replaces an existing pHYs chunk and is idempotent", () => {
  const old = Buffer.alloc(9);
  old.writeUInt32BE(2835, 0);
  old.writeUInt32BE(2835, 4);
  old[8] = 1;
  const once = setPngDpi(png(3, 3, [chunk("pHYs", old)]));
  const twice = setPngDpi(once);
  assert.equal(readChunks(twice).filter((c) => c.type === "pHYs").length, 1);
  assert.deepEqual(once, twice);
  assert.equal(readPhys(twice)!.x, 11811);
});

test("rejects non-PNG and truncated data", () => {
  assert.throws(() => setPngDpi(new Uint8Array([1, 2, 3])), /Not a PNG/);
  assert.throws(() => setPngDpi(png(3, 3).subarray(0, 40)), /truncated/);
});

test("homography maps the unit square onto the quad and back", () => {
  const quad: [number, number][] = [[10, 20], [110, 30], [100, 200], [20, 180]];
  const H = squareToQuad(quad), Hi = invert3(H);
  const map = (m: number[], x: number, y: number) => {
    const w = m[6] * x + m[7] * y + m[8];
    return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
  };
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
    map(H, u, v).forEach((n, j) => assert.ok(Math.abs(n - quad[i][j]) < 1e-6));
    map(Hi, ...quad[i]).forEach((n, j) => assert.ok(Math.abs(n - [u, v][j]) < 1e-6));
  });
});

test("layout crops only mild ratios", () => {
  assert.equal(layout({ width: 4500, height: 5400 }).cover, true);
  assert.equal(layout({ width: 3000, height: 800 }).cover, false);
  assert.equal(layout({ width: 3000, height: 800 }).size, 800);
});

test("fallback metadata is deterministic and marketplace-safe", () => {
  for (const name of ["retro-sunset_wave FINAL.png", "1.png", `${"longword ".repeat(30)}.png`]) {
    const a = fallbackMetadata(name, ["orange", "purple"]);
    assert.deepEqual(a, fallbackMetadata(name, ["orange", "purple"]));
    assert.ok(a.title.length <= 140);
    assert.ok(a.tags.length >= 13 && a.tags.length <= 20, `${a.tags.length} tags`);
    assert.ok(a.tags.every((t) => t.length <= 20));
    assert.equal(new Set(a.tags).size, a.tags.length);
  }
});
