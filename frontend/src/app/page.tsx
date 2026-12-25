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

/** Public: anyone can read this page, so it must not show or load any data. */
export default function Home() {
  return (
    <div className="pb-20">
      <section className="relative -mt-2 mb-12 overflow-hidden rounded-3xl">
        <Image
          src="/hero-savanna.jpg"
          alt=""
          fill
          preload
          sizes="(max-width: 1280px) 100vw, 1240px"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-ink/90 via-ink/75 to-ink/50" />
        <div className="relative px-6 py-10 text-ink-foreground md:px-14 md:py-20">
          <p className="text-sm text-accent">
            <T k="homePlace" />
          </p>
          <h1 className="mt-3 max-w-3xl text-3xl leading-tight md:text-5xl">
            <T k="homeTitle" />
          </h1>
          <p className="mt-5 max-w-2xl md:text-lg">
            <T k="homeIntro" />
          </p>
          <StartButton />
        </div>
        <div className="shuka absolute inset-x-0 bottom-0 h-2" />
      </section>

      <section aria-labelledby="how" className="mb-12">
        <h2 id="how" className="mb-6 text-3xl">
          <T k="homeHow" />
        </h2>
        <ol className="grid gap-6 md:grid-cols-3">
          {HOW.map(([title, text], i) => (
            <li key={title} className="flex gap-4">
              <span aria-hidden className="font-display text-4xl text-primary">
                {i + 1}
              </span>
              <div>
                <h3 className="text-xl">
                  <T k={title} />
                </h3>
                <p className="mt-1">
                  <T k={text} />
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section aria-labelledby="consent" className="card-soft space-y-4 p-6">
          <h2 id="consent" className="text-2xl">
            <T k="homeConsent" />
          </h2>
          <div>
            <h3 className="font-sans font-semibold">
              <T k="homeKept" />
            </h3>
            <p>
              <T k="homeKeptText" />
            </p>
          </div>
          <div>
            <h3 className="font-sans font-semibold">
              <T k="homeWho" />
            </h3>
            <p>
              <T k="homeWhoText" />
            </p>
          </div>
        </section>
        <section aria-labelledby="withdraw" className="card-soft space-y-4 p-6">
          <h2 id="withdraw" className="text-2xl">
            <T k="homeWithdraw" />
          </h2>
          <p>
            <T k="homeWithdrawText" />
          </p>
          <p>
            <T k="homeWithdrawEffect" />
          </p>
        </section>
        {/* Add phone numbers only after the partner organisation has confirmed them. */}
        <section aria-labelledby="contact" className="card-soft p-6 md:col-span-2">
          <h2 id="contact" className="text-2xl">
            <T k="homeContact" />
          </h2>
          <p className="mt-2">
            <T k="homeContactText" />
          </p>
        </section>
      </div>
      <p className="mt-6 text-sm text-muted-foreground">
        <T k="leaveHint" />
      </p>
      <LeavePage />
    </div>
  );
}
