import { useState } from "react";
import { Check, Copy, Download, Loader2, RefreshCw, X } from "lucide-react";
import { cleanTags, MAX_TITLE, type Metadata } from "@/lib/metadata";

export default function MetadataPanel({ value, source, loading, onChange, onRegenerate, onDownload, onError }: {
  value: Metadata; source: "ai" | "fallback" | null; loading: boolean;
  onChange: (m: Metadata) => void; onRegenerate: () => void; onDownload: (kind: "txt" | "json") => void; onError: (m: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState("");

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      onError("Copy was blocked by the browser. Select the text and copy it manually.");
    }
  }

  function addTags() {
    const next = cleanTags([...value.tags, ...draft.split(",")]);
    if (draft.split(",").some((t) => t.trim().length > 20)) onError("Tags are limited to 20 characters each.");
    onChange({ ...value, tags: next });
    setDraft("");
  }

  const CopyButton = ({ id, text, label }: { id: string; text: string; label: string }) => (
    <button className="btn" onClick={() => copy(id, text)}>{copied === id ? <Check className="size-4" /> : <Copy className="size-4" />} {label}</button>
  );

  return (
    <section className="card">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold">Title and tags</h2>
        <span className="bg-lavender-soft rounded-full px-2 py-1 text-xs font-bold">
          {loading ? <Loader2 className="size-3 animate-spin" /> : source === "ai" ? "AI written" : "Local fallback"}
        </span>
      </div>
      <label className="mt-3 block text-sm font-bold">
        <span className="flex justify-between"><span>SEO title</span><span className="opacity-60">{value.title.length}/{MAX_TITLE}</span></span>
        <textarea rows={3} maxLength={MAX_TITLE} value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} className="border-line mt-1 w-full rounded-xl border p-3 font-medium" />
      </label>
      <p className="mt-3 flex justify-between text-sm font-bold">
        <span>Tags</span>
        <span className={value.tags.length < 13 ? "text-amber-700" : "opacity-60"}>{value.tags.length}/20{value.tags.length < 13 && " · aim for 13+"}</span>
      </p>
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {value.tags.map((t) => (
          <li key={t} className="border-line flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm">
            {t}
            <button className="cursor-pointer" aria-label={`Remove ${t}`} onClick={() => onChange({ ...value, tags: value.tags.filter((x) => x !== t) })}><X className="size-3" /></button>
          </li>
        ))}
      </ul>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); addTags(); }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add tags, comma separated" aria-label="Add tags" className="border-line min-w-0 flex-1 rounded-xl border px-3 text-sm" />
        <button className="btn" disabled={!draft.trim() || value.tags.length >= 20}>Add</button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        <CopyButton id="title" text={value.title} label="Copy title" />
        <CopyButton id="tags" text={value.tags.join(", ")} label="Copy tags" />
        <CopyButton id="etsy" text={value.tags.slice(0, 13).join(", ")} label="Copy first 13 (Etsy)" />
        <button className="btn" onClick={() => onDownload("txt")}><Download className="size-4" /> TXT</button>
        <button className="btn" onClick={() => onDownload("json")}><Download className="size-4" /> JSON</button>
        <button className="btn" disabled={loading} onClick={onRegenerate}><RefreshCw className="size-4" /> Regenerate</button>
      </div>
    </section>
  );
}
