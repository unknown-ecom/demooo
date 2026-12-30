export interface Metadata { title: string; tags: string[] }
export interface MetadataResponse extends Metadata { source: "ai" | "fallback"; notice?: string }

export const MAX_TITLE = 140;
export const MAX_TAG = 20; // Etsy's per-tag limit

export function cleanTags(tags: unknown[]): string[] {
  const out: string[] = [];
  for (const t of tags) {
    if (typeof t !== "string") continue;
    const tag = t.toLowerCase().replace(/[^\p{L}\p{N} '-]/gu, " ").replace(/\s+/g, " ").trim();
    if (tag && tag.length <= MAX_TAG && !out.includes(tag)) out.push(tag);
  }
  return out.slice(0, 20);
}

const NOISE = new Set(["png", "final", "copy", "design", "export", "transparent", "print", "file", "img", "image", "untitled", "artboard", "v1", "v2", "v3", "dpi", "the", "and"]);

const GENERIC = [
  "graphic tee", "graphic t-shirt", "unisex shirt", "gift for her", "gift for him", "birthday gift",
  "casual streetwear", "statement shirt", "aesthetic tee", "trendy apparel", "cool shirt design",
  "everyday tee", "gift for friend", "printed shirt", "art lover gift",
];

/** Same input, same output: built only from the file name and dominant colours. */
export function fallbackMetadata(fileName: string, colors: string[]): Metadata {
  const words = fileName
    .replace(/\.png$/i, "")
    .split(/[^\p{L}\p{N}]+/u)
    .map((w) => w.toLowerCase())
    .filter((w) => w.length > 2 && w.length <= 15 && !NOISE.has(w) && !/^\d+$/.test(w))
    .slice(0, 6);
  const cap = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  const subject = words.length ? cap(words.join(" ")) : cap(`${colors[0] ?? "original"} artwork`);
  let title = `${subject} Graphic T-Shirt, Unisex Tee, Gift for Her or Him`;
  if (title.length > MAX_TITLE) title = `${subject.slice(0, 100).trim()} Graphic T-Shirt`;
  const tags = cleanTags([
    words.slice(0, 2).join(" "),
    ...words.flatMap((w) => [w, `${w} shirt`, `${w} gift`]).slice(0, 9),
    ...colors.map((c) => `${c} graphic`),
    ...GENERIC,
  ]);
  return { title, tags };
}
