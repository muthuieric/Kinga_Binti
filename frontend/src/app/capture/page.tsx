import { PageHead } from "@/components/PageHead";
import { pageMetadata } from "@/lib/metadata";
import CaptureClient from "./client";

export const metadata = pageMetadata(
  "Capture a narrative — Kinga Binti",
  "Record a consented Swahili or Maa narrative and get an explainable classification.",
);

export default function Capture() {
  return (
    <>
      <PageHead
        eyebrow="Step 1 · Capture"
        title="Record a community narrative"
        desc="Type or record a community narrative in English, Swahili or Maa. The backend classifies it and stores it with consent audit."
      />
      <CaptureClient />
    </>
  );
}
