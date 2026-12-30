/** All coordinates are in a 1000×1000 scene. */
export type Point = [number, number];
export type GarmentKind = "torso" | "flat" | "hanger";

export interface Template {
  id: string;
  index: number;
  name: string;
  kind: GarmentKind;
  color: string;
  trimColor?: string;
  backdrop: [string, string];
  heather?: boolean;
  /** Print zone: top-left, top-right, bottom-right, bottom-left. */
  quad: [Point, Point, Point, Point];
  /** Horizontal wrap of the chest in radians (0 = flat). */
  curve: number;
  /** Optional photograph replacing the drawn garment (see public/mockups/manifest.json). */
  photo?: string;
  garment?: "tee" | "crew" | "hoodie";
  ghost?: boolean;
  scene?: string;
  seed?: number;
}

const torsoQuad: Template["quad"] = [[360, 335], [640, 335], [634, 705], [366, 705]];
const flatQuad: Template["quad"] = [[340, 325], [660, 325], [660, 745], [340, 745]];
const hangQuad: Template["quad"] = [[368, 395], [632, 395], [632, 740], [368, 740]];

const t = (index: number, id: string, name: string, kind: GarmentKind, color: string, extra: Partial<Template> = {}): Template => ({
  index, id, name, kind, color,
  backdrop: ["#F6F2EC", "#E6DFD4"],
  quad: kind === "torso" ? torsoQuad : kind === "flat" ? flatQuad : hangQuad,
  curve: kind === "torso" ? 0.55 : 0,
  ...extra,
});

export const TEMPLATES: Template[] = [
  t(1, "studio-white", "Studio Torso · White", "torso", "#EFEEEC", { backdrop: ["#D9D3E6", "#BFB6D2"] }),
  t(2, "studio-black", "Studio Torso · Black", "torso", "#1E1D22", { backdrop: ["#EFEAE2", "#D8D0C4"] }),
  t(3, "studio-lavender", "Studio Torso · Ghost Mannequin Tee", "torso", "#B59DE2", { ghost: true, trimColor: "#F6EEDC", backdrop: ["#FBF7EF", "#EDE5D6"] }),
  t(4, "flat-white", "Flat Lay · Crisp White", "flat", "#F3F2F0", { backdrop: ["#CDBFE9", "#B7A5DC"] }),
  t(5, "flat-charcoal", "Crewneck · Charcoal", "flat", "#2E2D31", { garment: "crew", }),
  t(6, "flat-heather", "Hoodie · Heather", "flat", "#AEADB1", { garment: "hoodie", heather: true }),
  t(7, "flat-navy", "Full Sleeve · Navy", "flat", "#232D4B", { garment: "crew", }),
  t(8, "flat-olive", "Hanging Hoodie · Olive", "hanger", "#5B5F3C", { garment: "hoodie", }),
  t(9, "hanging-crew", "Hanging Crewneck", "hanger", "#E9E0CD", { backdrop: ["#EDE8F5", "#D6CCEA"] }),
];

export const templateById = (id: string) => TEMPLATES.find((x) => x.id === id)!;
