import { MessageCircle, ShieldCheck, Undo2, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import { LeavePage } from "@/components/LeavePage";
import { StartButton } from "@/components/StartButton";
import { T, type Key } from "@/lib/i18n";

const HOW: [Key, Key][] = [
  ["homeAsk", "homeAskText"],
  ["homeTell", "homeTellText"],
  ["homeRead", "homeReadText"],
];

const CONSENT: [Key, Key][] = [
  ["homeKept", "homeKeptText"],
  ["homeWho", "homeWhoText"],
];

const TITLE = "Kinga Binti — Listening to communities to protect girls";

export const metadata: Metadata = {
  title: TITLE,
  description: "How Kinga Binti records community stories with consent, and how to withdraw it.",
  openGraph: {
    title: TITLE,
    description: "Community stories, recorded with consent.",
  },
  // Other sites are not told that a visitor came from here.
  referrer: "same-origin",
};

const Mark = ({ icon: Icon, className = "bg-muted" }: { icon: LucideIcon; className?: string }) => (
  <span
    aria-hidden
    className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-primary ${className}`}
  >
    <Icon className="h-5 w-5" />
  </span>
);

/** Public: anyone can read this page, so it must not show or load any data. */
export default function Home() {
  return (
    <div className="space-y-14 sm:space-y-20">
      <section className="relative overflow-hidden rounded-3xl shadow-lift">
        <Image
          src="/hero-savanna.jpg"
          alt=""
          fill
          preload
          sizes="(max-width: 1280px) 100vw, 1240px"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-ink/90 via-ink/75 to-ink/50" />
        <div className="relative px-6 pt-12 pb-14 text-ink-foreground sm:px-12 sm:pt-20 sm:pb-24 lg:px-16">
          <p className="text-sm font-semibold text-accent">
            <T k="homePlace" />
          </p>
          <h1 className="mt-4 max-w-3xl text-[2rem] leading-[1.15] sm:text-5xl lg:text-[3.5rem] lg:leading-[1.08]">
            <T k="homeTitle" />
          </h1>
          <p className="mt-6 max-w-xl leading-relaxed sm:text-lg">
            <T k="homeIntro" />
          </p>
          <StartButton />
        </div>
        <div className="shuka absolute inset-x-0 bottom-0 h-2" />
      </section>

      <section aria-labelledby="how">
        <h2 id="how" className="type-page">
          <T k="homeHow" />
        </h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-10">
          {HOW.map(([title, text], i) => (
            <li key={title} className="flex gap-4 border-t pt-6 md:block">
              <span
                aria-hidden
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary font-display text-lg font-semibold text-primary-foreground"
              >
                {i + 1}
              </span>
              <div className="md:mt-4">
                <h3 className="text-xl">
                  <T k={title} />
                </h3>
                <p className="mt-2">
                  <T k={text} />
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section aria-labelledby="consent" className="card-soft p-6 sm:p-8">
          <Mark icon={ShieldCheck} />
          <h2 id="consent" className="type-section mt-4">
            <T k="homeConsent" />
          </h2>
          <div className="mt-5 divide-y">
            {CONSENT.map(([title, text]) => (
              <div key={title} className="py-4 first:pt-0 last:pb-0">
                <h3 className="font-sans font-semibold tracking-normal">
                  <T k={title} />
                </h3>
                <p className="mt-1">
                  <T k={text} />
                </p>
              </div>
            ))}
          </div>
        </section>
        <section aria-labelledby="withdraw" className="card-soft p-6 sm:p-8">
          <Mark icon={Undo2} />
          <h2 id="withdraw" className="type-section mt-4">
            <T k="homeWithdraw" />
          </h2>
          <div className="mt-5 divide-y">
            <p className="pb-4">
              <T k="homeWithdrawText" />
            </p>
            <p className="pt-4">
              <T k="homeWithdrawEffect" />
            </p>
          </div>
        </section>
        {/* Add phone numbers only after the partner organisation has confirmed them. */}
        <section
          aria-labelledby="contact"
          className="flex flex-col gap-4 rounded-2xl bg-muted p-6 sm:flex-row sm:p-8 md:col-span-2"
        >
          <Mark icon={MessageCircle} className="bg-card" />
          <div>
            <h2 id="contact" className="type-section">
              <T k="homeContact" />
            </h2>
            <p className="mt-2 max-w-3xl">
              <T k="homeContactText" />
            </p>
          </div>
        </section>
        <p className="type-meta md:col-span-2">
          <T k="leaveHint" />
        </p>
      </div>
      <LeavePage />
    </div>
  );
}
