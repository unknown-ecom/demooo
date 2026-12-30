"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, Download, Loader2 } from "lucide-react";
import MetadataPanel from "./MetadataPanel";
import MockupGrid, { mockupFileName, type Slot } from "./MockupGrid";
import PlacementEditor from "./PlacementEditor";
import Toasts, { type Toast } from "./Toasts";
import UploadZone from "./UploadZone";
import VideoPanel, { type VideoSettings, type VideoState } from "./VideoPanel";
import { DEFAULT_PLACEMENT, type Placement, type Size } from "@/lib/chestMockupRenderer";
import { fallbackMetadata, type Metadata, type MetadataResponse } from "@/lib/metadata";
import { RenderClient } from "@/lib/renderClient";
import { TEMPLATES, type Template } from "@/lib/templates";
import { processUpload, type Design } from "@/lib/upload";
import WhiteSlot from "./WhiteSlot";
import Listings from "./Listings";
import { printPng, whitePng } from "@/lib/exports";
import { listingText } from "@/lib/listing";
import { buildPromoVideo } from "@/lib/videoBuilder";
import { buildZip, downloadBlob } from "@/lib/zipExporter";

type SizeMode = "source" | "square" | "portrait";
const MAX_OUTPUT = 6000;

function outputSize(design: Design, mode: SizeMode): Size {
  if (mode === "square") return { width: 2000, height: 2000 };
  if (mode === "portrait") return { width: 2000, height: 2500 };
  const k = Math.min(1, MAX_OUTPUT / Math.max(design.width, design.height));
  return { width: Math.round(design.width * k), height: Math.round(design.height * k) };
}

async function toBase64(url: string) {
  const blob = await (await fetch(url)).blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export default function Studio() {
  const client = useMemo(() => new RenderClient(), []);
  // Its own worker, so the editor stays responsive during a full-size batch.
  const previewClient = useMemo(() => new RenderClient(), []);
  const [base, setTemplates] = useState<Template[]>(TEMPLATES);
  const [theme, setTheme] = useState("");
  const [style, setStyle] = useState<"mix" | NonNullable<Template["garment"]>>("mix");
  const [cardBg, setCardBg] = useState<Record<string, string>>({});
  const [seeds, setSeeds] = useState<Record<string, number>>({});
  const templates = useMemo(() => base.map((t): Template => {
    const next = { ...t, scene: cardBg[t.id] || theme, seed: seeds[t.id] ?? 0 };
    if (style === "mix") return next;
    const flat = style === "tee" ? t.kind === "hanger" : t.kind === "torso";
    return { ...next, garment: style, ...(flat && { kind: "flat", curve: 0, ghost: false, quad: TEMPLATES[3].quad }) };
  }), [base, theme, style, cardBg, seeds]);
  const [design, setDesign] = useState<Design | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const [shared, setShared] = useState<Placement>(DEFAULT_PLACEMENT);
  const [overrides, setOverrides] = useState<Record<string, Placement>>({});
  const [activeId, setActiveId] = useState(TEMPLATES[0].id);
  const [scope, setScope] = useState<"all" | "one">("all");
  const [sizeMode, setSizeMode] = useState<SizeMode>("source");

  const [slots, setSlots] = useState<Record<string, Slot>>({});
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const rendered = useRef<Record<string, string>>({}); // id -> settings key of the current/in-flight render
  const generation = useRef(0);
  const chain = useRef(Promise.resolve());
  const [excluded, setExcluded] = useState<Set<string>>(new Set());

  const [meta, setMeta] = useState<Metadata>({ title: "", tags: [] });
  const [metaSource, setMetaSource] = useState<"ai" | "fallback" | null>(null);
  const [metaLoading, setMetaLoading] = useState(false);

  const [videoSettings, setVideoSettings] = useState<VideoSettings>({ format: "9:16", seconds: 8, caption: true });
  const [video, setVideo] = useState<VideoState>({ status: "idle", progress: 0, stage: "" });
  const videoAbort = useRef<AbortController | null>(null);
  const autoVideo = useRef(false);
  const [zipPct, setZipPct] = useState<number | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const uploading = useRef(false);

  const notify = useCallback((kind: Toast["kind"], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.filter((x) => x.text !== text), { id, kind, text }].slice(-4));
    if (kind === "info") setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 7000);
  }, []);

  useEffect(() => () => { client.dispose(); previewClient.dispose(); videoAbort.current?.abort(); }, [client, previewClient]);

  // Optional photographs that replace the drawn templates.
  useEffect(() => {
    fetch("/mockups/manifest.json")
      .then((r) => r.json())
      .then((m: { photos?: Record<string, { src: string; quad?: Template["quad"]; curve?: number }> }) => {
        setTemplates(TEMPLATES.map((t) => {
          const p = m.photos?.[t.id];
          return p ? { ...t, photo: `${location.origin}/mockups/${p.src}`, quad: p.quad ?? t.quad, curve: p.curve ?? t.curve } : t;
        }));
      })
      .catch(() => notify("error", "public/mockups/manifest.json could not be read; using the built-in templates."));
  }, [notify]);

  const placementFor = useCallback((id: string) => overrides[id] ?? shared, [overrides, shared]);

  const renderSlot = useCallback((template: Template, placement: Placement, size: Size, key: string) => {
    const gen = generation.current;
    rendered.current[template.id] = key;
    setSlots((s) => ({ ...s, [template.id]: { ...s[template.id], status: "rendering", stale: false, error: undefined } }));
    chain.current = chain.current.then(async () => {
      // Skip jobs superseded by a newer upload or newer settings.
      if (gen !== generation.current || rendered.current[template.id] !== key) return;
      try {
        const { png, thumb } = await client.render(template, placement, size);
        if (gen !== generation.current || rendered.current[template.id] !== key) return;
        const url = URL.createObjectURL(thumb);
        const old = slotsRef.current[template.id]?.url;
        if (old) URL.revokeObjectURL(old);
        setSlots((s) => ({ ...s, [template.id]: { status: "done", png: png!, thumb, url } }));
      } catch (e) {
        if (gen !== generation.current) return;
        const message = (e as Error).message;
        delete rendered.current[template.id];
        setSlots((s) => ({ ...s, [template.id]: { status: "error", error: message } }));
        notify("error", `${template.name}: ${message}`);
      }
    });
  }, [client, notify]);

  const keyFor = useCallback(
    (t: Template) => (design ? JSON.stringify([placementFor(t.id), outputSize(design, sizeMode), t]) : ""),
    [design, placementFor, sizeMode],
  );

  // Render everything that is out of date. Edits are debounced; the first batch starts at once.
  useEffect(() => {
    if (!design) return;
    const outdated = templates.filter((t) => rendered.current[t.id] !== keyFor(t));
    // A setting that was changed and then changed back needs no render.
    setSlots((s) => {
      const restored = templates.filter((t) => s[t.id]?.stale && !outdated.includes(t));
      if (!restored.length) return s;
      const next = { ...s };
      for (const t of restored) next[t.id] = { ...next[t.id], stale: false };
      return next;
    });
    if (!outdated.length) return;
    const first = outdated.every((t) => !rendered.current[t.id]);
    if (!first) {
      setSlots((s) => {
        const next = { ...s };
        for (const t of outdated) if (next[t.id]?.status === "done") next[t.id] = { ...next[t.id], stale: true };
        return next;
      });
    }
    const timer = setTimeout(() => {
      const size = outputSize(design, sizeMode);
      for (const t of outdated) renderSlot(t, placementFor(t.id), size, keyFor(t));
    }, first ? 0 : 800);
    return () => clearTimeout(timer);
  }, [design, templates, keyFor, placementFor, sizeMode, renderSlot]);

  const generateMetadata = useCallback(async (d: Design) => {
    const gen = generation.current;
    setMetaLoading(true);
    let result: MetadataResponse;
    try {
      const res = await fetch("/api/generate-metadata", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fileName: d.fileName, colors: d.dominantColors, image: await toBase64(d.previewUrl) }),
      });
      if (!res.ok) throw new Error(String(res.status));
      result = await res.json();
    } catch {
      result = { ...fallbackMetadata(d.fileName, d.dominantColors), source: "fallback", notice: "The metadata service was unreachable, so the local fallback was used." };
    }
    if (gen !== generation.current) return;
    setMeta({ title: result.title, tags: result.tags });
    setMetaSource(result.source);
    setMetaLoading(false);
    if (result.notice) notify("info", result.notice);
  }, [notify]);

  async function handleFile(file: File) {
    if (uploading.current) return;
    uploading.current = true;
    setBusy(true);
    setUploadError(null);
    try {
      const next = await processUpload(file);
      generation.current++;
      videoAbort.current?.abort();
      rendered.current = {};
      chain.current = Promise.resolve();
      client.dispose();
      client.setArt(next.bitmap);
      previewClient.dispose();
      previewClient.setArt(next.bitmap);
      setToasts([]);
      if (design) { URL.revokeObjectURL(design.previewUrl); design.bitmap.close(); }
      Object.values(slotsRef.current).forEach((s) => s.url && URL.revokeObjectURL(s.url));
      if (video.url) URL.revokeObjectURL(video.url);
      setSlots({});
      setShared(DEFAULT_PLACEMENT);
      setOverrides({});
      setExcluded(new Set());
      setVideo({ status: "idle", progress: 0, stage: "" });
      setMeta({ title: "", tags: [] });
      autoVideo.current = true;
      setDesign(next);
      void generateMetadata(next);
    } catch (e) {
      const message = (e as Error).message;
      setUploadError(message);
      notify("error", message);
    } finally {
      uploading.current = false;
      setBusy(false);
    }
  }

  const included = templates.filter((t) => !excluded.has(t.id));
  const ready = !!design && included.length > 0 && included.every((t) => slots[t.id]?.status === "done" && !slots[t.id]?.stale);
  const settled = !!design && included.every((t) => ["done", "error"].includes(slots[t.id]?.status ?? "") && !slots[t.id]?.stale);
  const caption = videoSettings.caption ? meta.title : "";
  const videoKey = JSON.stringify([videoSettings, caption, included.map((t) => rendered.current[t.id])]);
  const videoOutdated = !!video.blob && video.key !== videoKey;

  async function buildVideo() {
    const sources = included.map((t) => slotsRef.current[t.id]?.thumb).filter((b): b is Blob => !!b);
    videoAbort.current?.abort();
    const abort = new AbortController();
    videoAbort.current = abort;
    const key = videoKey;
    if (video.url) URL.revokeObjectURL(video.url);
    setVideo({ status: "working", progress: 0, stage: "Starting" });
    try {
      const out = await buildPromoVideo(sources, {
        ...videoSettings, title: caption, signal: abort.signal,
        onProgress: (progress, stage) => !abort.signal.aborted && setVideo({ status: "working", progress, stage }),
      });
      if (abort.signal.aborted) return;
      setVideo({ status: "done", progress: 1, stage: "Done", key, ...out, url: URL.createObjectURL(out.blob) });
    } catch (e) {
      if (abort.signal.aborted) return;
      const message = `Video failed: ${(e as Error).message}`;
      setVideo({ status: "error", progress: 0, stage: "", error: message });
      notify("error", message);
    }
  }

  // First video is automatic, once mockups and title are both in.
  useEffect(() => {
    if (autoVideo.current && settled && !metaLoading && meta.title) {
      autoVideo.current = false;
      void buildVideo();
    }
  });

  const textFile = () => listingText(meta);
  const jsonFile = () => JSON.stringify(meta, null, 2);

  async function downloadAll() {
    if (!design) return;
    setZipPct(0);
    try {
      const entries = [
        { name: "creyoco_print_300dpi.png", data: await printPng(design.bitmap, shared) },
        { name: "10_white.png", data: await whitePng(design.bitmap) },
        ...included.map((t) => ({ name: `mockups/${mockupFileName(t)}`, data: slots[t.id].png! })),
        ...(video.blob && !videoOutdated ? [{ name: `creyoco_promo.${video.extension}`, data: video.blob }] : []),
        { name: "creyoco_listing.txt", data: textFile() },
        { name: "creyoco_listing.json", data: jsonFile() },
      ];
      downloadBlob(await buildZip(entries, setZipPct), "creyoco_assets.zip");
    } catch (e) {
      notify("error", `ZIP failed, possibly out of memory: ${(e as Error).message}. Download files individually.`);
    } finally {
      setZipPct(null);
    }
  }

  const videoIncluded = !!video.blob && !videoOutdated;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="bg-lavender grid size-10 place-items-center rounded-xl text-xl font-extrabold">C</span>
          <div>
            <h1 className="text-xl font-extrabold">CreyoCo</h1>
            <p className="text-sm opacity-70">One design in. Print file, mockups, video and listing out.</p>
          </div>
        </div>
      </header>

      <UploadZone design={design} busy={busy} error={uploadError} onFile={handleFile} />

      <section className="card space-y-3">
        <label className="block text-sm font-bold">Background Theme Prompt
          <input className="border-line mt-1 w-full rounded-xl border p-2 font-medium" value={theme} onChange={(e) => setTheme(e.target.value)} placeholder="warm sunlit wooden desk" />
        </label>
        <div className="flex flex-wrap gap-2">
          {["minimalist concrete studio", "warm sunlit wooden desk", "Christmas living room", "urban brick wall"].map((c) => <button key={c} className="btn" onClick={() => setTheme(c)}>{c}</button>)}
          <select aria-label="Garment style" className="btn" value={style} onChange={(e) => setStyle(e.target.value as typeof style)}>
            <option value="mix">Mixed garments</option><option value="tee">Short-sleeve tees</option><option value="crew">Crewneck / full sleeve</option><option value="hoodie">Hoodies</option>
          </select>
        </div>
      </section>

      {design && (
        <>
          <div ref={editorRef}>
            <PlacementEditor
              key={design.previewUrl} client={previewClient} templates={templates} activeId={activeId} scope={scope}
              placement={placementFor(activeId)} overridden={!!overrides[activeId]}
              onActive={setActiveId}
              onScope={(s) => {
                // "All 9" adopts what is on screen and drops per-template overrides.
                if (s === "all") { setShared(placementFor(activeId)); setOverrides({}); }
                setScope(s);
              }}
              onChange={(p) => (scope === "all" ? (setShared(p), setOverrides({})) : setOverrides((o) => ({ ...o, [activeId]: p })))}
              onClearOverride={() => setOverrides(({ [activeId]: _, ...rest }) => rest)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
            <label htmlFor="size">Mockup size</label>
            <select id="size" value={sizeMode} onChange={(e) => setSizeMode(e.target.value as SizeMode)} className="border-line rounded-xl border bg-white p-2 font-medium">
              <option value="source">Match source ({outputSize(design, "source").width}×{outputSize(design, "source").height})</option>
              <option value="square">Square 2000×2000</option>
              <option value="portrait">Portrait 2000×2500</option>
            </select>
            {Math.max(design.width, design.height) > MAX_OUTPUT && sizeMode === "source" && <span className="font-medium opacity-70">Capped at {MAX_OUTPUT}px to protect memory.</span>}
          </div>

          <MockupGrid
            templates={templates} slots={slots} excluded={excluded}
            onToggle={(id) => setExcluded((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; })}
            onRerender={(id) => setSeeds((s) => ({ ...s, [id]: (s[id] ?? 0) + 1 }))}
            onBg={(id, v) => setCardBg((s) => ({ ...s, [id]: v }))} tenth={<WhiteSlot art={design.bitmap} />}
            onEdit={(id) => { setActiveId(id); setScope("one"); editorRef.current?.scrollIntoView({ behavior: "smooth" }); }}
            onDownload={(id) => downloadBlob(slots[id].png!, mockupFileName(templates.find((t) => t.id === id)!))}
          />

          <div className="grid items-start gap-5 lg:grid-cols-2">
            <VideoPanel video={video} settings={videoSettings} canBuild={ready} outdated={videoOutdated}
              onSettings={setVideoSettings} onBuild={buildVideo}
              onDownload={() => downloadBlob(video.blob!, `creyoco_promo.${video.extension}`)} />
            <MetadataPanel value={meta} source={metaSource} loading={metaLoading} onChange={setMeta}
              onRegenerate={() => generateMetadata(design)} onError={(m) => notify("error", m)}
              onDownload={(k) => downloadBlob(new Blob([k === "txt" ? textFile() : jsonFile()], { type: k === "txt" ? "text/plain" : "application/json" }), `creyoco_listing.${k}`)} />
          </div>

          <Listings meta={meta} />

          <section className="card flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold">Downloads</h2>
              <p className="text-sm opacity-70">
                {!ready ? "ZIP unlocks when the selected mockups finish rendering." : `Print file, ${included.length} mockups, title and tags${videoIncluded ? ", video" : " (no current video yet)"}.`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn" onClick={() => printPng(design.bitmap, shared).then((b) => downloadBlob(b, "creyoco_print_300dpi.png"), (e) => notify("error", e.message))}><Download className="size-4" /> creyoco_print_300dpi.png</button>
              <button className="btn btn-primary" disabled={!ready || zipPct !== null || metaLoading || video.status === "working"} onClick={downloadAll}>
                {zipPct !== null ? <Loader2 className="size-4 animate-spin" /> : <Archive className="size-4" />}
                {zipPct !== null ? `Zipping ${Math.round(zipPct)}%` : "Download All (ZIP)"}
              </button>
            </div>
          </section>
        </>
      )}
      <Toasts toasts={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </div>
  );
}
