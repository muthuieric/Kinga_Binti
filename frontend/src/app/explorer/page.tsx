import { pageMetadata } from "@/lib/metadata";
import ExplorerClient from "./client";

export const metadata = pageMetadata(
  "Stories — Kinga Binti",
  "Search the stories recorded by your organisation.",
);

export default function Explorer() {
  return <ExplorerClient />;
}
