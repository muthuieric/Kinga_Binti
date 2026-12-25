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
      <div className="card-soft mb-10 grid divide-y px-5 sm:px-6 md:grid-cols-3 md:divide-x md:divide-y-0 md:px-0">
        {FACTS.map(([title, text]) => (
          <section key={title} className="py-5 md:p-6">
            <h2 className="type-card">
              <T k={title} />
            </h2>
            <p className="mt-1.5 text-[0.9375rem]">
              <T k={text} />
            </p>
          </section>
        ))}
      </div>
      <Ledger />
    </>
  );
}
