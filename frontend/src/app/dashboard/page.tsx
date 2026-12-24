import Link from "next/link";
import { IfAllowed } from "@/components/IfAllowed";
import { pageMetadata } from "@/lib/metadata";
import { Overview } from "./overview";

export const metadata = pageMetadata(
  "Analyst dashboard — Kinga Binti",
  "Early-warning overview of community narratives across Narok and Kajiado.",
);

const STEPS = [
  "Capture",
  "Consent gate",
  "Bilingual NLP",
  "Explain",
  "Validate",
  "Explore & export",
];

const DASH_ROUTES: [string, string, string][] = [
  ["/explorer", "Explorer", "Search & export stories"],
  ["/map", "Risk map", "Where signs are growing"],
  ["/validation", "Validation", "How accurate the app is"],
  ["/ethics", "Ethics ledger", "Consent records"],
];

export default function Dashboard() {
  return (
    <>
      <section className="relative mb-10 overflow-hidden rounded-3xl bg-ink p-8 text-ink-foreground md:p-12">
        <div className="shuka absolute inset-x-0 bottom-0 h-2" />
        <p className="text-xs uppercase tracking-[0.25em] text-accent">Role 03 · Coordinator</p>
        <h1 className="mt-3 max-w-3xl text-4xl leading-tight md:text-5xl">
          Hear the community early. Act before harm happens.
        </h1>
        <p className="mt-4 max-w-2xl text-ink-foreground/75">
          Kinga Binti classifies Swahili and Maa narratives for early signals of <em>ukeketaji</em>{" "}
          and <em>ndoa za mapema</em> — consent-first and explainable.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            href="/capture"
            className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition hover:brightness-105"
          >
            Capture a narrative
          </Link>
          <IfAllowed page="/map">
            <Link
              href="/map"
              className="rounded-full border border-ink-foreground/25 px-5 py-2.5 text-sm transition hover:bg-ink-foreground/10"
            >
              View risk map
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
              <p className="font-display text-lg">{t} →</p>
              <p className="text-xs text-muted-foreground">{d}</p>
            </Link>
          </IfAllowed>
        ))}
      </div>

      <Overview />

      <div className="card-soft mt-6 p-6">
        <p className="mb-4 text-xs font-semibold uppercase tracking-[0.2em] text-primary">
          Workflow
        </p>
        <ol className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {STEPS.map((s, i) => (
            <li key={s} className="rounded-xl bg-muted p-3">
              <span className="font-display text-2xl text-primary">{i + 1}</span>
              <p className="text-sm font-medium">{s}</p>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
