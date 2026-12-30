/** Browser helper that exports the blank built-in templates (public/mockups/placeholders). */
import { paintScene } from "../lib/garmentPainter";
import { TEMPLATES } from "../lib/templates";

(window as unknown as { render: () => Promise<[string, string][]> }).render = () =>
  Promise.all(
    TEMPLATES.map(async (t): Promise<[string, string]> => {
      const blob = await paintScene(t, 600).scene.convertToBlob({ type: "image/jpeg", quality: 0.85 });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      return [`${String(t.index).padStart(2, "0")}_${t.id}.jpg`, btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""))];
    }),
  );
