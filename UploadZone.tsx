import { useState } from "react";
import { FileImage, Loader2, UploadCloud } from "lucide-react";
import type { Design } from "@/lib/upload";

export default function UploadZone({ design, busy, error, onFile }: {
  design: Design | null; busy: boolean; error: string | null; onFile: (f: File) => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <section className="card">
      <div className="flex flex-col gap-4 md:flex-row md:items-stretch">
        <label
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && !busy) onFile(f); }}
          className={`flex flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-8 text-center focus-within:border-lavender ${over ? "border-lavender bg-lavender-soft" : "border-line"}`}
        >
          {busy ? <Loader2 className="text-lavender size-8 animate-spin" /> : <UploadCloud className="text-lavender size-8" />}
          <span className="font-bold">{busy ? "Checking your design…" : design ? "Drop another PNG to replace it" : "Drop your transparent PNG here"}</span>
          <span className="text-sm opacity-70">or click to choose a file · up to 25 MB</span>
          <input type="file" accept="image/png,.png" className="sr-only" disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
        </label>
        {design && (
          <div className="border-line flex gap-4 rounded-2xl border p-4 md:w-96">
            <div className="size-28 shrink-0 rounded-xl bg-[repeating-conic-gradient(#ddd_0_25%,#fff_0_50%)] bg-[length:16px_16px] p-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={design.previewUrl} alt="Your trimmed artwork" className="size-full object-contain" />
            </div>
            <div className="min-w-0 text-sm">
              <p className="flex items-center gap-1 font-bold"><FileImage className="size-4 shrink-0" /><span className="truncate">{design.fileName}</span></p>
              <p>Original {design.width}×{design.height}px</p>
              <p>Artwork {design.trim.width}×{design.trim.height}px</p>
              <p>Print {(design.width / 300).toFixed(1)}×{(design.height / 300).toFixed(1)} in at 300 DPI</p>
              {design.warnings.map((w) => <p key={w} className="text-amber-700">{w}</p>)}
            </div>
          </div>
        )}
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </section>
  );
}
