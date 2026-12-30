import { NextResponse } from "next/server";
import { cleanTags, fallbackMetadata, MAX_TITLE, type MetadataResponse } from "@/lib/metadata";

export const runtime = "nodejs";

const MAX_IMAGE_CHARS = 3_000_000;

export async function POST(req: Request) {
  let body: { fileName?: unknown; colors?: unknown; image?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const fileName = typeof body?.fileName === "string" ? body.fileName.slice(0, 200) : "design.png";
  const colors = Array.isArray(body?.colors) ? body.colors.filter((c): c is string => typeof c === "string").slice(0, 3) : [];
  const image = typeof body?.image === "string" && body.image.length <= MAX_IMAGE_CHARS ? body.image : null;
  const fallback = (notice: string) =>
    NextResponse.json({ ...fallbackMetadata(fileName, colors), source: "fallback", notice } satisfies MetadataResponse);

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return fallback("No ANTHROPIC_API_KEY set, so title and tags were built from the file name and colours.");
  if (!image) return fallback("No usable preview image was sent.");

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
        max_tokens: 2000,
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/png", data: image } },
            {
              type: "text",
              text: `This is artwork to be printed on a t-shirt. Write marketplace listing metadata for Etsy, Shopify and Redbubble. Describe only what is visible; never use brand, character or celebrity names. Reply with JSON only: {"title": string of at most ${MAX_TITLE} characters, "tags": array of 16 lowercase tags, each at most 20 characters, strongest first}.`,
            },
          ],
        }],
      }),
    });
    if (!res.ok) return fallback(`The AI service returned an error (${res.status}), so the local fallback was used.`);
    const json = (await res.json()) as { content: { type: string; text?: string }[] };
    const text = json.content.filter((c) => c.type === "text").map((c) => c.text).join("");
    const parsed = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    const tags = cleanTags([...(parsed.tags ?? []), ...fallbackMetadata(fileName, colors).tags]).slice(0, Math.max(13, Math.min(20, parsed.tags?.length ?? 13)));
    const title = String(parsed.title ?? "").trim().slice(0, MAX_TITLE);
    if (!title) return fallback("The AI reply was incomplete, so the local fallback was used.");
    return NextResponse.json({ title, tags, source: "ai" } satisfies MetadataResponse);
  } catch {
    return fallback("The AI request failed, so the local fallback was used.");
  }
}
