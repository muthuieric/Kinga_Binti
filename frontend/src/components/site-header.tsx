"use client";

import {
  ClipboardCheck,
  Globe,
  House,
  Languages,
  LayoutDashboard,
  Library,
  MapPin,
  Menu as MenuLines,
  NotebookPen,
  ScrollText,
  Target,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/lib/auth";
import { useOutbox } from "@/lib/outbox";
import { HOME_PAGE, LOGIN_PAGE, canOpen } from "@/lib/pages";
import { SECTIONS } from "@/lib/site";
import { useT, type Key, type UiLang } from "@/lib/i18n";
import type { Role } from "@/shared/types";
import { AccountMenu } from "./AccountMenu";
import { HelpButton } from "./HelpButton";
import { Logo } from "./Logo";
import { Notice } from "./Notice";
import { PendingBadge } from "./OutboxPanel";

type NavLink = { href: string; k: Key; icon?: LucideIcon };

const PAGES: NavLink[] = [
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

const linksTo = (hrefs: string[]) => hrefs.map((href) => PAGES.find((p) => p.href === href)!);

/** `inBar`: beside each other in the header. Otherwise a list with icons in the menu. */
function NavLinks({
  links,
  label,
  className,
  inBar = false,
  onOpen,
}: {
  links: NavLink[];
  label: Key;
  className: string;
  inBar?: boolean;
  onOpen: () => void;
}) {
  const { t } = useT();
  const pathname = usePathname();
  return (
    <nav aria-label={t(label)} className={className}>
      {links.map(({ href, k, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onOpen}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-12 items-center gap-3 font-display font-medium transition-colors ${inBar ? "rounded-full px-3.5 text-sm whitespace-nowrap" : "rounded-xl px-4 text-[0.9375rem]"} ${active ? "bg-primary-soft text-primary" : "hover:text-primary"}`}
          >
            {!inBar && Icon && <Icon aria-hidden className="h-5 w-5 shrink-0" />}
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

function MenuLinks({
  title,
  links,
  className,
  onClose,
}: {
  title: Key;
  links: NavLink[];
  className?: string;
  onClose: () => void;
}) {
  const { t } = useT();
  return (
    <div className={className}>
      <p className="type-meta mb-1 px-4 font-semibold">{t(title)}</p>
      <NavLinks links={links} label={title} className="grid gap-1" onOpen={onClose} />
    </div>
  );
}

function Menu({ main, more, onClose }: { main: NavLink[]; more: NavLink[]; onClose: () => void }) {
  const { t } = useT();
  const { user } = useAuth();
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-2 py-5 sm:grid-cols-2 sm:px-6">
      {main.length > 0 && (
        <div className="space-y-5">
          <MenuLinks
            title="mainPages"
            links={main}
            onClose={onClose}
            {...(more.length > 0 && { className: "lg:hidden" })}
          />
          {more.length > 0 && <MenuLinks title="more" links={more} onClose={onClose} />}
        </div>
      )}
      <div className="space-y-6 border-t px-4 pt-5 sm:border-t-0 sm:pt-0">
        <div className="space-y-2">
          <p className="type-meta font-semibold">{t("uiLanguage")}</p>
          <div className="w-fit">
            <LangSwitch />
          </div>
        </div>
        {user ? <AccountMenu /> : <LoginLink onOpen={onClose} />}
      </div>
    </div>
  );
}

function LoginLink({ onOpen }: { onOpen: () => void }) {
  const { t } = useT();
  return (
    <Link href={LOGIN_PAGE} onClick={onOpen} className="btn btn-secondary">
      {t("login")}
    </Link>
  );
}

/** One bar that stays at the top of every page, so that Help is always within reach. */
export function SiteHeader() {
  const { user } = useAuth();
  const { t } = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useId();
  const close = () => setOpen(false);
  const MenuIcon = open ? X : MenuLines;

  const mayOpen = user && !user.must_change_password;
  const main = mayOpen ? linksTo(MAIN[user.role]) : user ? [] : SECTIONS;
  const more = mayOpen ? PAGES.filter((p) => !main.includes(p) && canOpen(user.role, p.href)) : [];
  // Visitors on the home page see its parts in the bar once there is room for them.
  const visiting = !user && pathname === HOME_PAGE;

  return (
    <header
      className="sticky top-0 z-40 border-b bg-card/90 backdrop-blur-lg"
      onKeyDown={(e) => {
        // Escape in a dialog closes that dialog only.
        if (e.key !== "Escape" || !open || (e.target as Element).closest("dialog")) return;
        close();
        button.current?.focus();
      }}
    >
      <div className="wide flex items-center gap-1 py-2.5 sm:gap-3">
        <Link
          href="/"
          onClick={close}
          aria-label={`Kinga Binti, ${t("home")}`}
          className="flex min-h-12 min-w-[2.375rem] items-center"
        >
          <Logo compact />
        </Link>
        {(mayOpen || visiting) && (
          <NavLinks
            links={main}
            label="mainPages"
            className={`ml-3 hidden ${visiting ? "xl:flex" : "gap-1 lg:flex"}`}
            inBar
            onOpen={close}
          />
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-3">
          <HelpButton />
          <button
            ref={button}
            type="button"
            aria-expanded={open}
            aria-controls={panel}
            onClick={() => setOpen(!open)}
            aria-label={t(open ? "close" : "menu")}
            className="btn btn-secondary px-0 sm:px-5"
          >
            <MenuIcon aria-hidden className="h-6 w-6 sm:hidden" />
            <span className="hidden sm:inline">{t(open ? "close" : "menu")}</span>
          </button>
        </div>
      </div>
      <StatusStrip />
      {/* Over the page, so that nothing on it moves. */}
      <div
        id={panel}
        hidden={!open}
        className="absolute inset-x-0 top-full max-h-[calc(100dvh-4.5rem)] overflow-y-auto border-y bg-card shadow-lift"
      >
        {open && <Menu main={main} more={more} onClose={close} />}
      </div>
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
