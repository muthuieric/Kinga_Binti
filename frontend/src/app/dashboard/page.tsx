import { ArrowRight } from "lucide-react";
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
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {PAGES.map(([href, name, about]) => (
          <IfAllowed key={href} page={href}>
            <Link
              href={href}
              className="card-soft group flex items-center justify-between gap-4 p-5 transition-colors hover:border-primary"
            >
              <span>
                <span className="type-card block">
                  <T k={name} />
                </span>
                <span className="type-meta mt-0.5 block">
                  <T k={about} />
                </span>
              </span>
              <ArrowRight
                aria-hidden
                className="h-5 w-5 shrink-0 text-primary transition-transform group-hover:translate-x-1 motion-reduce:transition-none"
              />
            </Link>
          </IfAllowed>
        ))}
      </div>
      <section aria-labelledby="flow" className="mt-10 border-t pt-10">
        <h2 id="flow" className="type-section mb-6">
          <T k="workflow" />
        </h2>
        <ol className="grid gap-4 lg:grid-cols-5 lg:gap-6">
          {STEPS.map((step, i) => (
            <li key={step} className="flex items-center gap-3 lg:block">
              <span
                aria-hidden
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted font-display font-semibold text-primary lg:mb-3"
              >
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
