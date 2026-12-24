import { PageHead } from "@/components/PageHead";
import { pageMetadata } from "@/lib/metadata";
import { Report } from "./report";

export const metadata = pageMetadata(
  "Field validation — Kinga Binti",
  "Model predictions compared against community annotations: Cohen's Kappa, Macro F1 and confusion matrix.",
  "Model predictions compared against community annotations.",
);

export default function Validation() {
  return (
    <>
      <PageHead
        eyebrow="Step 5 · Review"
        title="Field validation"
        desc="NLP predictions vs. human ground-truth annotations."
      />
      <Report />
    </>
  );
}
