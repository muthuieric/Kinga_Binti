import Link from "next/link";
import { IfAllowed } from "@/components/IfAllowed";
import { T, type Key } from "@/lib/i18n";
import { pageMetadata } from "@/lib/metadata";
import { Overview } from "./overview";

export const metadata = pageMetadata(
  "Analyst dashboard — Kinga Binti",
  "Early-warning overview of community narratives across Narok and Kajiado.",
);

const STEPS: Key[] = [
  "capture",
  "step_consent",
  "step_nlp",
  "step_explain",
  "step_validate",
  "step_export",
];

const DASH_ROUTES: [string, Key, Key][] = [
  ["/explorer", "explorer", "explorerCard"],
  ["/map", "map", "mapCard"],
  ["/validation", "validation", "validationCard"],
  ["/ethics", "ethics", "ethicsCard"],
];

export default function Dashboard() {
  return (
    <>
      <section className="relative mb-10 overflow-hidden rounded-3xl bg-ink p-8 text-ink-foreground md:p-12">
        <div className="shuka absolute inset-x-0 bottom-0 h-2" />
        <p className="text-xs uppercase tracking-[0.25em] text-accent">
          <T k="dashEyebrow" />
        </p>
        <h1 className="mt-3 max-w-3xl text-4xl leading-tight md:text-5xl">
          <T k="dashTitle" />
        </h1>
        <p className="mt-4 max-w-2xl text-ink-foreground/75">
          <T k="dashDesc" />
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            href="/capture"
            className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition hover:brightness-105"
          >
            <T k="captureNarrative" />
          </Link>
          <IfAllowed page="/map">
            <Link
              href="/map"
              className="rounded-full border border-ink-foreground/25 px-5 py-2.5 text-sm transition hover:bg-ink-foreground/10"
            >
              <T k="viewMap" />
            </Link>
          </IfAllowed>
        </div>
      </section>

      <div className="mb-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {DASH_ROUTES.map(([to, t, d]) => (
          <IfAllowed key={to} page={to}>
            <Link
              href={to}
              className="card-soft p-4 transition hover:-translate-y-0.5 hover:border-primary"
            >
              <p className="font-display text-lg">
                <T k={t} /> →
              </p>
              <p className="text-xs text-muted-foreground">
                <T k={d} />
              </p>
            </Link>
          </IfAllowed>
        ))}
      </div>

      <Overview />

      <div className="card-soft mt-6 p-6">
        <p className="mb-4 text-xs font-semibold uppercase tracking-[0.2em] text-primary">
          <T k="workflow" />
        </p>
        <ol className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {STEPS.map((s, i) => (
            <li key={s} className="rounded-xl bg-muted p-3">
              <span className="font-display text-2xl text-primary">{i + 1}</span>
              <p className="text-sm font-medium">
                <T k={s} />
              </p>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
