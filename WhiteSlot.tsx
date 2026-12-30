import { useEffect, useState } from "react";
import { whitePng } from "@/lib/exports";
import { downloadBlob } from "@/lib/zipExporter";

export default function WhiteSlot({ art }: { art: ImageBitmap }) {
  const [out, setOut] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    let url = "", live = true;
    whitePng(art).then((blob) => live && setOut({ blob, url: (url = URL.createObjectURL(blob)) }), console.error);
    return () => { live = false; URL.revokeObjectURL(url); };
  }, [art]);
  return (
    <li className="border-line overflow-hidden rounded-2xl border">
      {out ? <img src={out.url} alt="Artwork on white" className="aspect-square w-full bg-white" /> : <div className="bg-lavender-soft aspect-square animate-pulse" />}
      <div className="p-2">
        <button className="btn btn-primary w-full" disabled={!out} onClick={() => downloadBlob(out!.blob, "10_white.png")}>Download 10th PNG</button>
      </div>
    </li>
  );
}
