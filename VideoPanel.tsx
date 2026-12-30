import { Clapperboard, Download, Loader2 } from "lucide-react";

export interface VideoSettings { format: "9:16" | "1:1"; seconds: number; caption: boolean }
export interface VideoState {
  status: "idle" | "working" | "done" | "error";
  progress: number; stage: string; url?: string; blob?: Blob; extension?: "mp4" | "webm"; key?: string; error?: string;
}

export default function VideoPanel({ video, settings, canBuild, outdated, onSettings, onBuild, onDownload }: {
  video: VideoState; settings: VideoSettings; canBuild: boolean; outdated: boolean;
  onSettings: (s: VideoSettings) => void; onBuild: () => void; onDownload: () => void;
}) {
  const working = video.status === "working";
  return (
    <section className="card">
      <h2 className="text-lg font-extrabold">Promo video</h2>
      <div className="mt-3 flex flex-wrap items-end gap-3 text-sm font-bold">
        <label>Format
          <select value={settings.format} onChange={(e) => onSettings({ ...settings, format: e.target.value as VideoSettings["format"] })} className="border-line mt-1 block rounded-xl border bg-white p-2 font-medium">
            <option value="9:16">9:16 vertical</option>
            <option value="1:1">1:1 square</option>
          </select>
        </label>
        <label>Length: {settings.seconds}s
          <input type="range" min={6} max={10} step={1} value={settings.seconds} onChange={(e) => onSettings({ ...settings, seconds: Number(e.target.value) })} className="mt-2 block" />
        </label>
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" className="accent-lavender" checked={settings.caption} onChange={(e) => onSettings({ ...settings, caption: e.target.checked })} /> Title caption
        </label>
      </div>
      <div className="bg-ivory border-line mt-3 grid min-h-72 place-items-center overflow-hidden rounded-2xl border p-2">
        {working ? (
          <div className="w-3/4 text-center text-sm">
            <Loader2 className="text-lavender mx-auto size-7 animate-spin" />
            <p className="mt-2 font-semibold">{video.stage}… {Math.round(video.progress * 100)}%</p>
            <progress className="accent-lavender w-full" value={video.progress} max={1} />
          </div>
        ) : video.url ? (
          <video src={video.url} controls playsInline loop muted className="max-h-[28rem] max-w-full rounded-xl" />
        ) : (
          <p className="text-sm opacity-60">{video.error ?? "The video builds after the mockups finish."}</p>
        )}
      </div>
      {outdated && !working && <p className="mt-2 text-sm text-amber-700">Mockups or settings changed. Regenerate to update the video.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn" disabled={!canBuild || working} onClick={onBuild}><Clapperboard className="size-4" /> {video.url ? "Regenerate" : "Generate"} video</button>
        <button className="btn btn-primary" disabled={!video.blob || working || outdated} onClick={onDownload}><Download className="size-4" /> creyoco_promo.{video.extension ?? "mp4"}</button>
      </div>
    </section>
  );
}
