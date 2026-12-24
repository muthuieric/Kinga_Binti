import { PageHead } from "@/components/PageHead";
import { pageMetadata } from "@/lib/metadata";
import { Report } from "./report";

export const metadata = pageMetadata(
  "Field validation — Kinga Binti",
  "Keyword-lexicon results compared against community annotations: Cohen's Kappa, Macro F1 and confusion matrix.",
  "Keyword-lexicon results compared against community annotations.",
);

export default function Validation() {
  return (
    <>
      <PageHead
        eyebrow="Step 5 · Review"
        title="Field validation"
        desc="What the keyword lexicon detected vs. human ground-truth annotations. No model is trained."
      />
      <Report />
    </>
  );
}
