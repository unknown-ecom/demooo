import { useEffect, useRef, useState } from "react";
import { Download, Loader2, RefreshCw, SlidersHorizontal, X, ZoomIn } from "lucide-react";
import type { Template } from "@/lib/templates";

export interface Slot {
  status: "idle" | "rendering" | "done" | "error";
  png?: Blob;
  thumb?: Blob;
  url?: string;
  error?: string;
  stale?: boolean;
}

export const mockupFileName = (t: Template) => `${String(t.index).padStart(2, "0")}_${t.id}.png`;

export default function MockupGrid({ templates, slots, excluded, onToggle, onRerender, onEdit, onDownload, onBg, tenth }: {
  templates: Template[]; slots: Record<string, Slot>; excluded: Set<string>;
  onToggle: (id: string) => void; onRerender: (id: string) => void; onEdit: (id: string) => void; onDownload: (id: string) => void;
  onBg: (id: string, v: string) => void; tenth: React.ReactNode;
}) {
  const [zoom, setZoom] = useState<string | null>(null);
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const png = zoom ? slots[zoom]?.png : undefined;

  useEffect(() => {
    if (!png) return;
    const url = URL.createObjectURL(png);
    setZoomUrl(url);
    if (!dialog.current?.open) dialog.current?.showModal();
    return () => URL.revokeObjectURL(url);
  }, [png]);

  const done = templates.filter((t) => slots[t.id]?.status === "done" && !slots[t.id]?.stale).length;

  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold">Mockups</h2>
        <p className="text-sm font-semibold" aria-live="polite">{done} of {templates.length} ready</p>
      </div>
      <div className="bg-lavender-soft mt-2 h-2 overflow-hidden rounded-full" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={templates.length}>
        <div className="bg-lavender h-full transition-all" style={{ width: `${(done / templates.length) * 100}%` }} />
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        {templates.map((t) => {
          const s = slots[t.id] ?? { status: "idle" };
          const busy = s.status === "rendering" || s.stale;
          return (
            <li key={t.id} data-testid="slot" data-status={s.stale ? "stale" : s.status} className={`border-line overflow-hidden rounded-2xl border ${excluded.has(t.id) ? "opacity-50" : ""}`}>
              <div className="bg-ivory relative aspect-square">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {s.url && <img src={s.url} alt={`${t.name} mockup`} className="size-full object-contain" />}
                {busy && <div className="absolute inset-0 grid place-items-center bg-white/50"><Loader2 className="text-lavender-deep size-7 animate-spin" /></div>}
                {s.status === "error" && <p role="alert" className="absolute inset-0 grid place-items-center p-3 text-center text-sm text-red-700">{s.error}</p>}
              </div>
              <div className="space-y-2 p-2">
                <label className="flex items-center gap-2 text-xs font-bold">
                  <input type="checkbox" className="accent-lavender" checked={!excluded.has(t.id)} onChange={() => onToggle(t.id)} />
                  <span className="truncate" title={t.name}>{String(t.index).padStart(2, "0")} {t.name}</span>
                </label>
                <input aria-label={`Background for ${t.name}`} placeholder="Background override, then Enter" className="border-line w-full rounded-lg border p-1 text-xs"
                  onBlur={(e) => onBg(t.id, e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
                <div className="grid grid-cols-4 gap-1">
                  <button className="btn !px-0" disabled={!s.png} onClick={() => setZoom(t.id)} aria-label={`Zoom ${t.name}`}><ZoomIn className="size-4" /></button>
                  <button className="btn !px-0" onClick={() => onEdit(t.id)} aria-label={`Adjust ${t.name}`}><SlidersHorizontal className="size-4" /></button>
                  <button className="btn !px-0" disabled={busy} onClick={() => onRerender(t.id)} title="Regenerate" aria-label={`Regenerate ${t.name}`}><RefreshCw className="size-4" /></button>
                  <button className="btn !px-0" disabled={!s.png || busy} onClick={() => onDownload(t.id)} aria-label={`Download ${t.name}`}><Download className="size-4" /></button>
                </div>
              </div>
            </li>
          );
        })}
        {tenth}
      </ul>
      <dialog ref={dialog} onClose={() => setZoom(null)} onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[92vh] max-w-[92vw] rounded-2xl bg-white p-2 backdrop:bg-black/70">
        <button className="btn absolute top-3 right-3 !px-2" onClick={() => dialog.current?.close()} aria-label="Close"><X className="size-4" /></button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {zoomUrl && <img src={zoomUrl} alt="Full-size mockup" className="max-h-[88vh] max-w-full object-contain" />}
      </dialog>
    </section>
  );
}
