import { PageHead } from "@/components/PageHead";
import { T } from "@/lib/i18n";
import { pageMetadata } from "@/lib/metadata";
import { Online } from "./online";

export const metadata = pageMetadata(
  "Online sources — Kinga Binti",
  "Public posts and news, kept apart from the stories.",
);

export default function OnlinePage() {
  return (
    <>
      <PageHead title={<T k="online" />} desc={<T k="onlDesc" />} />
      <Online />
    </>
  );
}
