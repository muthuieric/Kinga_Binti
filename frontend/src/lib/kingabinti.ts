import type { Category, SubCountyName } from "@/shared/domain";

export type Lang = "sw" | "maa";

export type SubCounty = {
  id: string;
  name: SubCountyName;
  county: string;
};

export const SUB_COUNTIES: readonly SubCounty[] = [
  { id: "narok-north", name: "Narok North", county: "Narok" },
  { id: "narok-south", name: "Narok South", county: "Narok" },
  { id: "narok-east", name: "Narok East", county: "Narok" },
  { id: "narok-west", name: "Narok West", county: "Narok" },
  { id: "trans-mara-east", name: "Trans Mara East", county: "Narok" },
  { id: "trans-mara-west", name: "Trans Mara West", county: "Narok" },
  { id: "kajiado-north", name: "Kajiado North", county: "Kajiado" },
  { id: "kajiado-central", name: "Kajiado Central", county: "Kajiado" },
  { id: "kajiado-east", name: "Kajiado East", county: "Kajiado" },
  { id: "kajiado-west", name: "Kajiado West", county: "Kajiado" },
  { id: "kajiado-south", name: "Kajiado South", county: "Kajiado" },
];

type Marker = {
  term: string;
  cat: Category;
  weight: number;
  en: string;
  lang: Lang;
  index: number;
};

export type Analysis = {
  category: Category;
  confidence: number;
  scores: Record<Category, number>;
  markers: Marker[];
  stance: "needs review" | "descriptive" | "opposition";
};
