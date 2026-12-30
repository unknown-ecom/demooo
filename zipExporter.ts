import JSZip from "jszip";

export interface ZipEntry { name: string; data: Blob | string }

export async function buildZip(entries: ZipEntry[], onProgress?: (pct: number) => void): Promise<Blob> {
  const zip = new JSZip();
  for (const e of entries) zip.file(e.name, e.data);
  // PNG and MP4 are already compressed: STORE keeps this fast and light on memory.
  return zip.generateAsync({ type: "blob", compression: "STORE", streamFiles: true }, (m) => onProgress?.(m.percent));
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
