import { PageHead } from "@/components/PageHead";
import { T } from "@/lib/i18n";
import { pageMetadata } from "@/lib/metadata";
import { Report } from "./report";

export const metadata = pageMetadata(
  "Accuracy — Kinga Binti",
  "How often the app's guess matches what people said a story is about.",
);

export default function Accuracy() {
  return (
    <>
      <PageHead
        eyebrow={<T k="validation" />}
        title={<T k="accTitle" />}
        desc={<T k="accDesc" />}
      />
      <Report />
    </>
  );
}
