import Link from "next/link";
import { IfAllowed } from "@/components/IfAllowed";
import { PageHead } from "@/components/PageHead";
import { T, type Key } from "@/lib/i18n";
import { pageMetadata } from "@/lib/metadata";
import { Overview } from "./overview";

export const metadata = pageMetadata(
  "Overview — Kinga Binti",
  "How many stories were recorded in Narok and Kajiado, and what reviewers found.",
);

const STEPS: Key[] = ["flow_ask", "flow_record", "flow_mark", "flow_review", "flow_count"];

const PAGES: [href: string, name: Key, about: Key][] = [
  ["/review", "review", "reviewCard"],
  ["/explorer", "explorer", "explorerCard"],
  ["/map", "map", "mapCard"],
  ["/validation", "validation", "validationCard"],
  ["/ethics", "ethics", "ethicsCard"],
];

export default function Dashboard() {
  return (
    <>
      <PageHead title={<T k="dashTitle" />} desc={<T k="dashDesc" />} />
      <Overview />
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PAGES.map(([href, name, about]) => (
          <IfAllowed key={href} page={href}>
            <Link href={href} className="card-soft p-5 hover:border-primary">
              <p className="font-display text-lg">
                <T k={name} /> →
              </p>
              <p className="text-sm text-muted-foreground">
                <T k={about} />
              </p>
            </Link>
          </IfAllowed>
        ))}
      </div>
      <section aria-labelledby="flow" className="card-soft mt-6 p-5">
        <h2 id="flow" className="mb-4 text-2xl">
          <T k="workflow" />
        </h2>
        <ol className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {STEPS.map((step, i) => (
            <li key={step} className="flex items-baseline gap-3 rounded-xl bg-muted p-3 sm:block">
              <span aria-hidden className="font-display text-2xl text-primary">
                {i + 1}
              </span>
              <p className="font-medium">
                <T k={step} />
              </p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
