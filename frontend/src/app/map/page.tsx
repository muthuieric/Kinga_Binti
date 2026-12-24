import { pageMetadata } from "@/lib/metadata";
import MapClient from "./client";

export const metadata = pageMetadata(
  "Spatial risk map — Kinga Binti",
  "Risk and practice prevalence across the 11 sub-counties of Narok and Kajiado.",
);

export default function RiskMap() {
  return <MapClient />;
}
