import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { DEFAULT_PLACEMENT, type Placement } from "@/lib/chestMockupRenderer";
import type { RenderClient } from "@/lib/renderClient";
import type { Template } from "@/lib/templates";

const CONTROLS = [
  { key: "scale", label: "Scale", min: 0.2, max: 1.5, step: 0.01, show: (v: number) => `${Math.round(v * 100)}%` },
  { key: "x", label: "Horizontal", min: -0.5, max: 0.5, step: 0.005, show: (v: number) => `${Math.round(v * 100)}` },
  { key: "y", label: "Vertical", min: -0.5, max: 0.5, step: 0.005, show: (v: number) => `${Math.round(v * 100)}` },
  { key: "rotation", label: "Rotation", min: -45, max: 45, step: 0.5, show: (v: number) => `${v}°` },
] as const;

const clamp = (v: number) => Math.max(-0.5, Math.min(0.5, v));

export default function PlacementEditor({ client, templates, activeId, placement, overridden, scope, onActive, onScope, onChange, onClearOverride }: {
  client: RenderClient; templates: Template[]; activeId: string; placement: Placement; overridden: boolean;
  scope: "all" | "one"; onActive: (id: string) => void; onScope: (s: "all" | "one") => void;
  onChange: (p: Placement) => void; onClearOverride: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<{ template: Template; placement: Placement } | null>(null);
  const drawing = useRef(false);
  const drag = useRef<{ x: number; y: number; start: Placement } | null>(null);
  const template = templates.find((t) => t.id === activeId)!;

  // Draw only the newest state: slider moves that arrive mid-render are coalesced.
  useEffect(() => {
    latest.current = { template, placement };
    if (drawing.current) return;
    drawing.current = true;
    (async () => {
      while (latest.current) {
        const job = latest.current;
        latest.current = null;
        try {
          const { thumb } = await client.render(job.template, job.placement, { width: 720, height: 720 }, { full: false, thumb: 720 });
          const bitmap = await createImageBitmap(thumb);
          canvasRef.current?.getContext("2d")?.drawImage(bitmap, 0, 0);
          bitmap.close();
          setError(null);
        } catch (e) {
          setError((e as Error).message);
        }
      }
      drawing.current = false;
    })();
  }, [client, template, placement]);

  return (
    <section className="card">
      <h2 className="text-lg font-extrabold">Chest placement</h2>
      <div className="mt-3 grid gap-5 md:grid-cols-[minmax(0,26rem)_1fr]">
        <div>
          <canvas ref={canvasRef} width={720} height={720} tabIndex={0}
            aria-label={`${template.name} preview. Drag, or use arrow keys, to move the artwork.`}
            className="border-line aspect-square w-full cursor-grab touch-none rounded-2xl border active:cursor-grabbing"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, start: placement }; }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) return;
              const px = e.currentTarget.getBoundingClientRect().width / 1000;
              const [tl, tr, , bl] = template.quad;
              onChange({ ...d.start,
                x: clamp(d.start.x + (e.clientX - d.x) / px / (tr[0] - tl[0])),
                y: clamp(d.start.y + (e.clientY - d.y) / px / (bl[1] - tl[1])) });
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(e) => {
              const step: Record<string, [number, number]> = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] };
              const s = step[e.key];
              if (!s) return;
              e.preventDefault();
              onChange({ ...placement, x: clamp(placement.x + s[0]), y: clamp(placement.y + s[1]) });
            }} />
          {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        </div>
        <div className="space-y-4">
          <label className="block text-sm font-bold">
            Preview template
            <select value={activeId} onChange={(e) => onActive(e.target.value)} className="border-line mt-1 block w-full rounded-xl border bg-white p-2 font-medium">
              {templates.map((t) => <option key={t.id} value={t.id}>{t.index}. {t.name}</option>)}
            </select>
          </label>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-1 text-sm font-bold">Changes apply to</legend>
            {(["all", "one"] as const).map((s) => (
              <button key={s} className={`btn ${scope === s ? "btn-primary" : ""}`} aria-pressed={scope === s} onClick={() => onScope(s)}>
                {s === "all" ? "Apply to all 9" : "This template only"}
              </button>
            ))}
          </fieldset>
          {overridden && (
            <p className="bg-lavender-soft rounded-lg p-2 text-sm">
              This template has its own placement. <button className="cursor-pointer font-bold underline" onClick={onClearOverride}>Use the shared one</button>
            </p>
          )}
          {CONTROLS.map((c) => (
            <label key={c.key} className="block text-sm font-bold">
              <span className="flex justify-between"><span>{c.label}</span><span className="tabular-nums opacity-70">{c.show(placement[c.key])}</span></span>
              <input type="range" className="w-full" min={c.min} max={c.max} step={c.step} value={placement[c.key]}
                onChange={(e) => onChange({ ...placement, [c.key]: Number(e.target.value) })} />
            </label>
          ))}
          <button className="btn" onClick={() => onChange({ ...placement, x: 0 })}>Center X</button>
          <button className="btn" onClick={() => onChange({ ...placement, y: 0 })}>Center Y</button>
          <button className="btn" onClick={() => onChange(DEFAULT_PLACEMENT)}><RotateCcw className="size-4" /> Reset placement</button>
        </div>
      </div>
    </section>
  );
}
