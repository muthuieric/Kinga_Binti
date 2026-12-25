import { T } from "@/lib/i18n";
import { pageMetadata } from "@/lib/metadata";
import CaptureClient from "./client";

export const metadata = pageMetadata(
  "Record a story — Kinga Binti",
  "Record a story after the narrator has given consent.",
);

export default function Capture() {
  return (
    <>
      <h1 className="mx-auto mb-4 max-w-2xl text-xl">
        <T k="captureTitle" />
      </h1>
      <CaptureClient />
    </>
  );
}
