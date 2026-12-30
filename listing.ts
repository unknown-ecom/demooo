import type { Metadata } from "./metadata";

export const describe = ({ title, tags }: Metadata) =>
  `${title}\n\nOriginal chest-print design, made for tees, crewnecks and hoodies. A thoughtful gift for fans of ${tags.slice(0, 3).join(", ")}.\n\nCheck the size chart before ordering.`;

export const PLATFORMS = { Etsy: [140, 13], Shopify: [70, 20], Redbubble: [100, 15], Amazon: [200, 7] } as const;

export const listingText = (m: Metadata) =>
  Object.entries(PLATFORMS).map(([name, [t, n]]) => `== ${name} ==\n${m.title.slice(0, t)}\n${m.tags.slice(0, n).join(", ")}`).join("\n\n") + `\n\n== Description ==\n${describe(m)}\n`;
