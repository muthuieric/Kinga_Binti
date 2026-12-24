import { PageHead } from "@/components/PageHead";
import { pageMetadata } from "@/lib/metadata";
import { Ledger } from "./ledger";

export const metadata = pageMetadata(
  "Ethics & consent ledger — Kinga Binti",
  "What the signed consent log shows for each narrative, and withdrawal of consent.",
);

const PRINCIPLES = [
  ["Consent is mandatory", "No narrative is stored or analysed without explicit consent."],
  ["Pseudonymisation", "Text is separated from demographics; records carry KB-NAR tokens."],
  ["Right to be forgotten", "Withdrawing consent purges the linked record."],
  ["Network isolation", "Databases are bound to the local host, never exposed publicly."],
];

export default function Ethics() {
  return (
    <>
      <PageHead
        eyebrow="Ubuntu governance"
        title="Ethics & consent ledger"
        desc="Umuntu ngumuntu ngabantu — every record belongs to the community that shared it. This page shows what was recorded. It is not proof of legal compliance."
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PRINCIPLES.map(([t, d]) => (
          <div key={t} className="card-soft border-t-4 border-t-primary p-5">
            <p className="font-semibold">{t}</p>
            <p className="mt-1 text-sm text-muted-foreground">{d}</p>
          </div>
        ))}
      </div>
      <Ledger />
    </>
  );
}
