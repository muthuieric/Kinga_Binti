import { PageHead } from "@/components/PageHead";
import { T, type Key } from "@/lib/i18n";
import { pageMetadata } from "@/lib/metadata";
import { Ledger } from "./ledger";

export const metadata = pageMetadata(
  "Consent records — Kinga Binti",
  "What was recorded about consent for each story, and withdrawal of consent.",
);

const FACTS: [Key, Key][] = [
  ["ethAsk", "ethAskText"],
  ["ethCode", "ethCodeText"],
  ["ethDelete", "ethDeleteText"],
];

export default function Ethics() {
  return (
    <>
      <PageHead title={<T k="ethTitle" />} desc={<T k="ethDesc" />} />
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        {FACTS.map(([title, text]) => (
          <section key={title} className="card-soft p-5">
            <h2 className="text-lg">
              <T k={title} />
            </h2>
            <p className="mt-1">
              <T k={text} />
            </p>
          </section>
        ))}
      </div>
      <Ledger />
    </>
  );
}
