import { pageMetadata } from "@/lib/metadata";
import TranslateClient from "./client";

export const metadata = pageMetadata(
  "English to Maa translator — Kinga Binti",
  "Draft awareness messages in Maa from English, for review by a Maa speaker.",
  "Draft awareness messages in Maa from English.",
);

export default function Translate() {
  return <TranslateClient />;
}
