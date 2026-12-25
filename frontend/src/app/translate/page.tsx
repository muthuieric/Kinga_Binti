import { pageMetadata } from "@/lib/metadata";
import TranslateClient from "./client";

export const metadata = pageMetadata(
  "Translate — Kinga Binti",
  "Drafts of outreach messages in Maa, Kiswahili and English, to be checked by a speaker.",
);

export default function Translate() {
  return <TranslateClient />;
}
