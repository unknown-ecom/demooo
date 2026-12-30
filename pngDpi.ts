/** Lossless PNG DPI tagging: only the pHYs chunk changes, pixel data is never re-encoded. */
export const DPI_300_PPM = 11811; // 300 / 0.0254, rounded

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface PngChunk {
  type: string;
  start: number; // offset of the length field
  end: number; // offset just past the CRC
  data: Uint8Array;
}

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length > 8 && SIGNATURE.every((v, i) => bytes[i] === v);
}

export function readChunks(bytes: Uint8Array): PngChunk[] {
  if (!isPng(bytes)) throw new Error("Not a PNG file.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: PngChunk[] = [];
  let off = 8;
  while (off + 12 <= bytes.length) {
    const len = view.getUint32(off);
    const end = off + 12 + len;
    if (end > bytes.length) throw new Error("PNG file is truncated or corrupt.");
    const type = String.fromCharCode(...bytes.subarray(off + 4, off + 8));
    chunks.push({ type, start: off, end, data: bytes.subarray(off + 8, off + 8 + len) });
    off = end;
    if (type === "IEND") break;
  }
  if (chunks[0]?.type !== "IHDR" || chunks.at(-1)?.type !== "IEND") {
    throw new Error("PNG file is truncated or corrupt.");
  }
  return chunks;
}

export function readHeader(bytes: Uint8Array) {
  const chunks = readChunks(bytes);
  const ihdr = chunks[0].data;
  const v = new DataView(ihdr.buffer, ihdr.byteOffset, ihdr.byteLength);
  const colorType = ihdr[9];
  return {
    width: v.getUint32(0),
    height: v.getUint32(4),
    hasAlphaInfo: colorType === 4 || colorType === 6 || chunks.some((c) => c.type === "tRNS"),
  };
}

export function readPhys(bytes: Uint8Array) {
  const phys = readChunks(bytes).find((c) => c.type === "pHYs");
  if (!phys) return null;
  const v = new DataView(phys.data.buffer, phys.data.byteOffset, phys.data.byteLength);
  return { x: v.getUint32(0), y: v.getUint32(4), unit: phys.data[8] };
}

function physChunk(ppm: number): Uint8Array {
  const chunk = new Uint8Array(21);
  const v = new DataView(chunk.buffer);
  v.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  v.setUint32(8, ppm);
  v.setUint32(12, ppm);
  chunk[16] = 1; // unit: metre
  v.setUint32(17, crc32(chunk.subarray(4, 17)));
  return chunk;
}

/** Returns a copy of the PNG with exactly one pHYs chunk, placed right after IHDR. */
export function setPngDpi(bytes: Uint8Array, ppm = DPI_300_PPM): Uint8Array<ArrayBuffer> {
  const chunks = readChunks(bytes);
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  for (const c of chunks) {
    if (c.type === "pHYs") continue;
    parts.push(bytes.subarray(c.start, c.end));
    if (c.type === "IHDR") parts.push(physChunk(ppm));
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}
