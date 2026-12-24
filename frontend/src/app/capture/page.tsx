import { PageHead } from "@/components/PageHead";
import { T } from "@/lib/i18n";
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
        eyebrow={<T k="captureEyebrow" />}
        title={<T k="captureTitle" />}
        desc={<T k="captureDesc" />}
      />
      <CaptureClient />
    </>
  );
}
