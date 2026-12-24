import { pageMetadata } from "@/lib/metadata";
import ExplorerClient from "./client";

export const metadata = pageMetadata(
  "Narrative explorer — Kinga Binti",
  "Search, filter and export the consented narrative archive.",
);

export default function Explorer() {
  return <ExplorerClient />;
}
