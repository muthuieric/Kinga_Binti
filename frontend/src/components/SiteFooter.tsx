"use client";

import {
  ArrowRight,
  BadgeCheck,
  Facebook,
  Instagram,
  Linkedin,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Twitter,
  Youtube,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { FormEvent, ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { CONTACT, SECTIONS, openEmail } from "@/lib/site";
import { IconTile } from "./IconTile";
import { Logo } from "./Logo";

/** Without an address, only the icon is shown. */
const SOCIAL: { icon: LucideIcon; name: string; href?: string }[] = [
  { icon: Facebook, name: "Facebook" },
  { icon: Twitter, name: "X" },
  { icon: Instagram, name: "Instagram" },
  { icon: Linkedin, name: "LinkedIn" },
  { icon: Youtube, name: "YouTube" },
];

const DETAILS: [LucideIcon, string][] = [
  [MapPin, CONTACT.place],
  [Mail, CONTACT.email],
  [Phone, CONTACT.phone],
];

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="mb-5 w-fit border-b-2 border-primary-bright pb-2 text-base text-white">
        {title}
      </h2>
      {children}
    </div>
  );
}

function Newsletter() {
  const { t } = useT();
  const subscribe = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    openEmail("Newsletter", `${new FormData(e.currentTarget).get("email")}`);
  };
  return (
    <form
      onSubmit={subscribe}
      className="flex rounded-full border border-white/15 bg-white/5 p-1 focus-within:border-primary-bright"
    >
      <input
        name="email"
        type="email"
        required
        aria-label={t("email")}
        placeholder={t("email")}
        className="min-w-0 flex-1 bg-transparent px-4 outline-none"
      />
      <button
        aria-label={t("footerSubscribe")}
        className="gradient-brand grid place-items-center rounded-full"
      >
        <ArrowRight aria-hidden className="h-5 w-5" />
      </button>
    </form>
  );
}

/** At the end of the pages for work. */
export function FooterLine() {
  const { t } = useT();
  return (
    <footer className="bg-ink px-6 py-6 text-center text-sm text-ink-foreground">
      {t("footer")}
    </footer>
  );
}

/** At the end of the home page. */
export function SiteFooter() {
  const { t } = useT();
  return (
    <footer className="bg-ink text-ink-foreground">
      <div className="wide grid gap-10 pt-16 pb-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1.4fr]">
        <div className="space-y-5 sm:col-span-2 lg:col-span-1">
          <div className="text-white">
            <Logo />
          </div>
          <p className="max-w-sm">{t("footerAbout")}</p>
          <ul className="flex gap-2.5">
            {SOCIAL.map(({ icon: Icon, name, href }) => {
              const box = "grid h-11 w-11 place-items-center rounded-lg bg-white/5";
              return (
                <li key={name}>
                  {href ? (
                    <a href={href} aria-label={name} className={`${box} hover:bg-primary`}>
                      <Icon aria-hidden className="h-5 w-5" />
                    </a>
                  ) : (
                    <span aria-hidden className={box}>
                      <Icon className="h-5 w-5" />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <ul className="flex flex-wrap gap-2.5 text-sm">
            {(
              [
                [BadgeCheck, "whyConsent"],
                [ShieldCheck, "footerPrivacy"],
              ] as const
            ).map(([Icon, k]) => (
              <li key={k} className="flex items-center gap-2 rounded-full bg-white/5 px-4 py-2">
                <Icon aria-hidden className="h-4 w-4 text-accent" />
                {t(k)}
              </li>
            ))}
          </ul>
        </div>
        <Column title={t("footerLinks")}>
          <ul>
            {SECTIONS.map(({ href, k }) => (
              <li key={href}>
                <Link href={href} className="inline-flex min-h-11 items-center hover:text-white">
                  {t(k)}
                </Link>
              </li>
            ))}
          </ul>
        </Column>
        <div className="space-y-8">
          <Column title={t("homeContact")}>
            <ul className="space-y-3">
              {DETAILS.map(([icon, text]) => (
                <li key={text} className="flex items-center gap-3">
                  <IconTile icon={icon} tone="dark" />
                  {text}
                </li>
              ))}
            </ul>
          </Column>
          <Column title={t("footerNewsletter")}>
            <Newsletter />
          </Column>
        </div>
      </div>
      <p className="wide border-t border-white/10 py-6 text-sm">
        {t("footerRights", { year: 2026 })} {t("footer")}
      </p>
    </footer>
  );
}
