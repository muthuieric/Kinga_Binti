"use client";

import {
  ClipboardCheck,
  Globe,
  House,
  Languages,
  LayoutDashboard,
  Library,
  MapPin,
  NotebookPen,
  ScrollText,
  Target,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/lib/auth";
import { useOutbox } from "@/lib/outbox";
import { canOpen } from "@/lib/pages";
import { useT, type Key, type UiLang } from "@/lib/i18n";
import type { Role } from "@/shared/types";
import { AccountMenu } from "./AccountMenu";
import { HelpButton } from "./HelpButton";
import { Notice } from "./Notice";
import { PendingBadge } from "./OutboxPanel";

const PAGES: { href: string; k: Key; icon: LucideIcon }[] = [
  { href: "/capture", k: "capture", icon: NotebookPen },
  { href: "/review", k: "review", icon: ClipboardCheck },
  { href: "/explorer", k: "explorer", icon: Library },
  { href: "/dashboard", k: "dashboard", icon: LayoutDashboard },
  { href: "/map", k: "map", icon: MapPin },
  { href: "/validation", k: "validation", icon: Target },
  { href: "/online", k: "online", icon: Globe },
  { href: "/admin/users", k: "users", icon: Users },
  { href: "/ethics", k: "ethics", icon: ScrollText },
  { href: "/translate", k: "translate", icon: Languages },
  { href: "/", k: "home", icon: House },
];

/** What each role mostly works with. Everything else is under "More". */
const MAIN: Record<Role, string[]> = {
  field_worker: ["/capture", "/explorer"],
  reviewer: ["/review", "/explorer", "/map", "/validation"],
  coordinator: ["/dashboard", "/explorer", "/map", "/review"],
  admin: ["/dashboard", "/admin/users", "/ethics", "/explorer"],
};

const UI_LANGS: UiLang[] = ["en", "sw", "maa"];

function NavLinks({
  pages,
  label,
  className,
  icons = false,
  onOpen,
}: {
  pages: string[];
  label: Key;
  className: string;
  icons?: boolean;
  onOpen?: () => void;
}) {
  const { t } = useT();
  const pathname = usePathname();
  return (
    <nav aria-label={t(label)} className={className}>
      {pages.map((href) => {
        const { k, icon: Icon } = PAGES.find((p) => p.href === href)!;
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            {...(onOpen && { onClick: onOpen })}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-12 items-center gap-3 px-4 font-medium transition-colors ${icons ? "rounded-xl" : "rounded-full text-[0.9375rem]"} ${active ? "bg-ink text-ink-foreground" : "hover:bg-muted"}`}
          >
            {icons && <Icon aria-hidden className="h-5 w-5 shrink-0" />}
            {t(k)}
          </Link>
        );
      })}
    </nav>
  );
}

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** The organization that scripts/demo_data.py adds. */
const DEMO_ORG = "demo-seed";

/** Takes up space only while something is unusual: demo data, no connection, or stories that wait. */
function StatusStrip() {
  const { t } = useT();
  const { offline, user } = useAuth();
  const { entries } = useOutbox();
  const connected = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  // The browser may have a network while our server cannot be reached.
  const isOffline = offline || !connected;
  const isDemo = user?.org_slug === DEMO_ORG;
  if (!isDemo && !isOffline && !entries.length) return null;
  return (
    <div className="border-t bg-muted">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 px-4 text-sm sm:px-6">
        {isDemo && <p className="flex min-h-12 items-center font-semibold">{t("demoData")}</p>}
        {isOffline && (
          <p role="status" className="flex min-h-12 items-center gap-2 font-semibold">
            <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-warning" />
            {t("offline")}
          </p>
        )}
        <PendingBadge />
      </div>
    </div>
  );
}

export function LangSwitch() {
  const { lang, setLang, t } = useT();
  return (
    <div role="group" aria-label={t("uiLanguage")} className="flex rounded-full border bg-card">
      {UI_LANGS.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          className={`rounded-full px-3 text-sm font-semibold uppercase transition-colors ${lang === l ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function Menu({ main, more, onClose }: { main: string[]; more: string[]; onClose: () => void }) {
  const { t } = useT();
  const heading = "type-meta mb-1 px-4 font-semibold";
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-2 py-5 sm:grid-cols-2 sm:px-6">
      {more.length > 0 && (
        <div className="space-y-5">
          <div className="lg:hidden">
            <p className={heading}>{t("mainPages")}</p>
            <NavLinks
              pages={main}
              label="mainPages"
              className="grid gap-1"
              icons
              onOpen={onClose}
            />
          </div>
          <div>
            <p className={heading}>{t("more")}</p>
            <NavLinks pages={more} label="more" className="grid gap-1" icons onOpen={onClose} />
          </div>
        </div>
      )}
      <div className="space-y-6 border-t px-4 pt-5 sm:border-t-0 sm:pt-0">
        <div className="space-y-2">
          <p className="type-meta font-semibold">{t("uiLanguage")}</p>
          <div className="w-fit">
            <LangSwitch />
          </div>
        </div>
        <AccountMenu />
      </div>
    </div>
  );
}

/** One bar that stays at the top of every page, so that Help is always within reach. */
export function SiteHeader() {
  const { user } = useAuth();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useId();
  const close = () => setOpen(false);

  const mayOpen = user && !user.must_change_password;
  const main = mayOpen ? MAIN[user.role] : [];
  const more = mayOpen
    ? PAGES.map((p) => p.href).filter((p) => !main.includes(p) && canOpen(user.role, p))
    : [];

  return (
    <header
      className="sticky top-0 z-40 border-b bg-background"
      onKeyDown={(e) => {
        // Escape in a dialog closes that dialog only.
        if (e.key !== "Escape" || !open || (e.target as Element).closest("dialog")) return;
        close();
        button.current?.focus();
      }}
    >
      <div className="mx-auto flex max-w-7xl items-center gap-1.5 px-4 py-2 sm:gap-3 sm:px-6">
        <Link
          href="/"
          onClick={close}
          aria-label={`Kinga Binti, ${t("home")}`}
          className="flex min-h-12 min-w-12 shrink-0 items-center gap-2.5"
        >
          <span
            aria-hidden
            className="grid h-10 w-10 place-items-center rounded-full bg-primary font-display text-xl text-primary-foreground"
          >
            K
          </span>
          <span className="hidden font-display text-lg font-semibold whitespace-nowrap sm:block">
            Kinga Binti
          </span>
        </Link>
        {main.length > 0 && (
          <NavLinks
            pages={main}
            label="mainPages"
            className="ml-3 hidden gap-1 lg:flex"
            onOpen={close}
          />
        )}
        <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
          <HelpButton />
          {user ? (
            <>
              <button
                ref={button}
                type="button"
                aria-expanded={open}
                aria-controls={panel}
                onClick={() => setOpen(!open)}
                className="btn btn-secondary px-3 sm:px-5"
              >
                {t(open ? "close" : "menu")}
              </button>
            </>
          ) : (
            <LangSwitch />
          )}
        </div>
      </div>
      <StatusStrip />
      {user && (
        // Over the page, so that nothing on it moves.
        <div
          id={panel}
          hidden={!open}
          className="absolute inset-x-0 top-full max-h-[calc(100dvh-4.5rem)] overflow-y-auto border-y bg-background shadow-lift"
        >
          {open && <Menu main={main} more={more} onClose={close} />}
        </div>
      )}
    </header>
  );
}

/** Unchecked translations must not look like checked ones. */
export function MaaNotice() {
  const { lang, t } = useT();
  if (lang !== "maa") return null;
  return (
    <Notice tone="warning" role="note" className="mb-6 text-sm">
      {t("maaNotice")}
    </Notice>
  );
}
