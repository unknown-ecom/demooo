import { useState } from "react";
import type { Metadata } from "@/lib/metadata";
import { describe, PLATFORMS } from "@/lib/listing";

export default function Listings({ meta }: { meta: Metadata }) {
  const [site, setSite] = useState<keyof typeof PLATFORMS>("Etsy");
  const [titleMax, tagMax] = PLATFORMS[site];
  const rows = [["Title", meta.title.slice(0, titleMax)], ["Tags", meta.tags.slice(0, tagMax).join(", ")], ["Description", describe(meta)]];
  return (
    <section className="card space-y-3">
      <select aria-label="Marketplace" className="btn" value={site} onChange={(e) => setSite(e.target.value as keyof typeof PLATFORMS)}>
        {Object.keys(PLATFORMS).map((p) => <option key={p}>{p}</option>)}
      </select>
      {rows.map(([label, text]) => (
        <div key={label} className="flex items-start justify-between gap-3 text-sm">
          <p className="min-w-0 whitespace-pre-line"><b>{label}: </b>{text}</p>
          <button className="btn" onClick={() => navigator.clipboard.writeText(text)}>Copy {label.toLowerCase()}</button>
        </div>
      ))}
    </section>
  );
}
