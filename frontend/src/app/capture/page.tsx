import { PageHead } from "@/components/PageHead";
import { T } from "@/lib/i18n";
import { pageMetadata } from "@/lib/metadata";
import CaptureClient from "./client";

export const metadata = pageMetadata(
  "Capture a narrative — Kinga Binti",
  "Record a community narrative after the narrator has given consent.",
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
