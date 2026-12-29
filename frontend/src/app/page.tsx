import {
  BadgeCheck,
  BookOpenCheck,
  Flag,
  Heart,
  Languages,
  Mail,
  Route,
  Scale,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Undo2,
  Users,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import type { ReactNode } from "react";
import { Eyebrow } from "@/components/Eyebrow";
import { HelpButton } from "@/components/HelpButton";
import { HomeTitle } from "@/components/HomeTitle";
import { IconTile } from "@/components/IconTile";
import { StartButton } from "@/components/StartButton";
import { Steps } from "@/components/Steps";
import { T, type Key } from "@/lib/i18n";
import { SUB_COUNTIES } from "@/lib/kingabinti";
import { Contact } from "./contact";

const TITLE = "Kinga Binti — Protect the Girl";

export const metadata: Metadata = {
  title: TITLE,
  description:
    "Kinga Binti helps communities and health workers in Narok and Kajiado speak up about FGM and child marriage.",
  openGraph: {
    title: TITLE,
    description: "Every girl deserves to say no, and to be heard.",
  },
  // Other sites are not told that a visitor came from here.
  referrer: "same-origin",
};

type Point = { icon: LucideIcon; title: Key; text: Key };

const STATS: [string | number, Key][] = [
  [3, "statLanguages"],
  [SUB_COUNTIES.length, "statPlaces"],
  [3, "statTopics"],
  ["100+", "statTerms"],
];

const ABOUT: Point[] = [
  { icon: Languages, title: "aboutSpeaks", text: "aboutSpeaksText" },
  { icon: Users, title: "aboutLed", text: "aboutLedText" },
  { icon: ShieldCheck, title: "aboutEthical", text: "aboutEthicalText" },
];

const WORK: { image: string; tag: Key; title: Key; text: Key }[] = [
  { image: "report", tag: "workListenTag", title: "workListen", text: "workListenText" },
  { image: "respond", tag: "workRespondTag", title: "workRespond", text: "workRespondText" },
  {
    image: "language",
    tag: "workUnderstandTag",
    title: "workUnderstand",
    text: "workUnderstandText",
  },
];

const HOW: { title: Key; text: Key }[] = [
  { title: "homeAsk", text: "homeAskText" },
  { title: "homeTell", text: "homeTellText" },
  { title: "homeRead", text: "homeReadText" },
];

const WHY: Point[] = [
  { icon: BadgeCheck, title: "whyConsent", text: "whyConsentText" },
  { icon: Heart, title: "whyYours", text: "whyYoursText" },
  { icon: Undo2, title: "whyWithdraw", text: "whyWithdrawText" },
  { icon: WifiOff, title: "whyOffline", text: "whyOfflineText" },
  { icon: ScanSearch, title: "whyExplain", text: "whyExplainText" },
  { icon: Scale, title: "whyLaw", text: "whyLawText" },
];

const CONSENT: { title: Key; texts: Key[] }[] = [
  { title: "homeKept", texts: ["homeKeptText"] },
  { title: "homeWho", texts: ["homeWhoText"] },
  { title: "homeWithdraw", texts: ["homeWithdrawText", "homeWithdrawEffect"] },
];

/** One part of the page, with its label and heading in the middle. */
function Section({
  id,
  icon,
  label,
  title,
  text,
  white = false,
  children,
}: {
  id: string;
  icon: LucideIcon;
  label: Key;
  title: Key;
  text?: Key;
  white?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={white ? "bg-card" : ""}>
      <div className="wide py-16 sm:py-24">
        <div className="mx-auto mb-12 max-w-2xl text-center">
          <Eyebrow icon={icon}>
            <T k={label} />
          </Eyebrow>
          <h2 id={`${id}-title`} className="type-page mt-4">
            <T k={title} />
          </h2>
          {text && (
            <p className="mt-3 text-lg text-muted-foreground">
              <T k={text} />
            </p>
          )}
        </div>
        {children}
      </div>
    </section>
  );
}

const Picture = ({ name, sizes, first }: { name: string; sizes: string; first?: boolean }) => (
  <Image
    src={`/images/${name}.jpg`}
    alt=""
    fill
    sizes={sizes}
    className="object-cover"
    {...(first && { preload: true })}
  />
);

/** A figure on a small card that lies over the large picture. */
const Floating = ({
  icon,
  tone,
  text,
  className,
}: {
  icon: LucideIcon;
  tone: "brand" | "accent";
  text: Key;
  className: string;
}) => (
  <div
    className={`drift absolute flex max-w-80 items-center gap-3 rounded-2xl bg-card/90 px-4 py-3 shadow-soft backdrop-blur ${className}`}
  >
    <IconTile icon={icon} tone={tone} />
    <p className="text-sm leading-snug">
      <span className="block font-display text-lg leading-none font-bold">3</span>
      <T k={text} />
    </p>
  </div>
);

/** Public: anyone can read this page, so it must not show or load any data. */
export default function Home() {
  return (
    <>
      <section className="wide grid items-center gap-12 pt-8 pb-16 sm:pt-14 lg:grid-cols-2 lg:pb-24">
        <div>
          <Eyebrow icon={Sparkles}>
            <T k="homeEyebrow" />
          </Eyebrow>
          <HomeTitle />
          <p className="mt-6 max-w-xl text-lg text-muted-foreground">
            <T k="homeIntro" />
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <HelpButton>
              <T k="homeReport" />
            </HelpButton>
            <StartButton />
          </div>
        </div>
        <div className="relative lg:px-6">
          <div className="relative aspect-[4/4.4] overflow-hidden rounded-3xl shadow-soft">
            <Picture name="hero" sizes="(max-width: 1024px) 100vw, 580px" first />
          </div>
          <Floating
            icon={Languages}
            tone="brand"
            text="homeLanguages"
            className="top-[8%] left-3 lg:-left-4"
          />
          <Floating
            icon={ShieldCheck}
            tone="accent"
            text="homeTopics"
            className="right-3 bottom-[8%] [animation-delay:1s] lg:-right-2"
          />
        </div>
      </section>

      <div className="wide">
        <dl className="band grid grid-cols-2 lg:grid-cols-4">
          {STATS.map(([value, name]) => (
            <div
              key={name}
              className="flex flex-col-reverse justify-end px-3 py-8 text-center sm:py-11"
            >
              <dt className="font-semibold">
                <T k={name} />
              </dt>
              <dd className="type-figure mb-1 sm:text-[2.75rem]">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <section id="about" aria-labelledby="about-title" className="wide py-16 sm:py-24">
        <div className="card-soft grid items-center gap-12 p-5 sm:p-10 lg:grid-cols-2">
          <div className="relative mr-6 mb-10">
            <div className="relative aspect-[8/6.5] overflow-hidden rounded-3xl">
              <Picture name="community" sizes="(max-width: 1024px) 100vw, 540px" />
            </div>
            <div className="absolute -right-6 -bottom-10 aspect-[3/2] w-[46%] overflow-hidden rounded-2xl border-[6px] border-card shadow-soft">
              <Picture name="school" sizes="260px" />
            </div>
          </div>
          <div>
            <Eyebrow icon={Flag}>
              <T k="navAbout" />
            </Eyebrow>
            <h2 id="about-title" className="type-page mt-4">
              <T k="aboutTitle" />
            </h2>
            <div className="mt-4 space-y-3 text-muted-foreground">
              <p>
                <T k="aboutText1" />
              </p>
              <p>
                <T k="aboutText2" />
              </p>
            </div>
            <ul className="mt-6 space-y-5">
              {ABOUT.map(({ icon, title, text }) => (
                <li key={title} className="flex gap-4">
                  <IconTile icon={icon} />
                  <div>
                    <h3 className="type-card">
                      <T k={title} />
                    </h3>
                    <p className="type-meta">
                      <T k={text} />
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <Section id="work" icon={Heart} label="navWork" title="workTitle" text="workText" white>
        <ul className="grid gap-6 md:grid-cols-3">
          {WORK.map(({ image, tag, title, text }) => (
            <li key={title} className="reveal">
              <div className="card-soft lift h-full overflow-hidden">
                <div className="relative aspect-[16/11]">
                  <Picture name={image} sizes="(max-width: 768px) 100vw, 400px" />
                  <p className="absolute top-3.5 left-3.5 mr-3.5 rounded-full bg-card/95 px-3.5 py-1.5 font-display text-xs font-semibold text-primary">
                    <T k={tag} />
                  </p>
                </div>
                <div className="p-6">
                  <h3 className="type-card">
                    <T k={title} />
                  </h3>
                  <p className="mt-2 text-muted-foreground">
                    <T k={text} />
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="why" icon={BadgeCheck} label="navWhy" title="whyTitle">
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {WHY.map(({ icon, title, text }) => (
            <li key={title} className="reveal">
              <div className="card-soft lift h-full p-7">
                <IconTile icon={icon} tone="brand" size="lg" />
                <h3 className="type-card mt-5">
                  <T k={title} />
                </h3>
                <p className="mt-2 text-muted-foreground">
                  <T k={text} />
                </p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="how" icon={Route} label="homeHow" title="howTitle" white>
        <Steps steps={HOW} />
      </Section>

      <Section id="consent" icon={BookOpenCheck} label="navConsent" title="homeConsent">
        <div className="grid gap-6 lg:grid-cols-3">
          {CONSENT.map(({ title, texts }) => (
            <section key={title} className="card-soft p-7">
              <h3 className="type-card">
                <T k={title} />
              </h3>
              {texts.map((text) => (
                <p key={text} className="mt-3">
                  <T k={text} />
                </p>
              ))}
            </section>
          ))}
        </div>
      </Section>

      {/* National lines only, the same as in safeguarding.json. */}
      <section aria-labelledby="risk-title" className="wide pb-16 sm:pb-24">
        <div className="band flex flex-col items-center gap-5 px-6 py-14 text-center sm:py-16">
          <Heart aria-hidden className="h-10 w-10 fill-current" />
          <h2 id="risk-title" className="type-page max-w-2xl">
            <T k="riskTitle" />
          </h2>
          <p className="max-w-2xl text-lg">
            <T k="homeContactText" />
          </p>
          <HelpButton kind="btn-secondary">
            <T k="riskButton" />
          </HelpButton>
        </div>
      </section>

      <Section id="contact" icon={Mail} label="homeContact" title="contactTitle" white>
        <Contact />
      </Section>
    </>
  );
}
