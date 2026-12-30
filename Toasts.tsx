import { AlertTriangle, Info, X } from "lucide-react";

export interface Toast { id: number; kind: "error" | "info"; text: string }

export default function Toasts({ toasts, onClose }: { toasts: Toast[]; onClose: (id: number) => void }) {
  return (
    <div className="fixed right-4 bottom-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} role={t.kind === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-xl border bg-white p-3 text-sm shadow-lg ${t.kind === "error" ? "border-red-300" : "border-line"}`}>
          {t.kind === "error" ? <AlertTriangle className="size-4 shrink-0 text-red-600" /> : <Info className="text-lavender-deep size-4 shrink-0" />}
          <p className="flex-1">{t.text}</p>
          <button onClick={() => onClose(t.id)} aria-label="Dismiss" className="cursor-pointer"><X className="size-4" /></button>
        </div>
      ))}
    </div>
  );
}
