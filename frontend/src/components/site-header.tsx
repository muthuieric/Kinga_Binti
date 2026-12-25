"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/lib/auth";
import { useOutbox } from "@/lib/outbox";
import { canOpen } from "@/lib/pages";
import { useOnHide } from "@/lib/privacy";
import { useT, type Key, type UiLang } from "@/lib/i18n";
import type { Role } from "@/shared/types";
import { AccountMenu } from "./AccountMenu";
import { HelpButton } from "./HelpButton";
import { HideButton } from "./HideButton";
import { PendingBadge } from "./OutboxPanel";

const PAGES: { href: string; k: Key }[] = [
  { href: "/capture", k: "capture" },
  { href: "/review", k: "review" },
  { href: "/explorer", k: "explorer" },
  { href: "/dashboard", k: "dashboard" },
  { href: "/map", k: "map" },
  { href: "/validation", k: "validation" },
  { href: "/admin/users", k: "users" },
  { href: "/ethics", k: "ethics" },
  { href: "/translate", k: "translate" },
  { href: "/", k: "home" },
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
  onOpen,
}: {
  pages: string[];
  label: Key;
  className: string;
  onOpen?: () => void;
}) {
  const { t } = useT();
  const pathname = usePathname();
  return (
    <nav aria-label={t(label)} className={className}>
      {pages.map((href) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            {...(onOpen && { onClick: onOpen })}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-12 items-center rounded-full px-4 ${active ? "bg-ink text-ink-foreground" : "hover:bg-muted"}`}
          >
            {t(PAGES.find((p) => p.href === href)!.k)}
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

/** Takes up space only while something is unusual: no connection, or stories that wait. */
function StatusStrip() {
  const { t } = useT();
  const { offline } = useAuth();
  const { entries } = useOutbox();
  const connected = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  // The browser may have a network while our server cannot be reached.
  const isOffline = offline || !connected;
  if (!isOffline && !entries.length) return null;
  return (
    <div className="border-t bg-muted">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 px-4 text-sm">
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
          className={`rounded-full px-3 text-sm uppercase ${lang === l ? "bg-primary font-semibold text-primary-foreground" : ""}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function Menu({ main, more, onClose }: { main: string[]; more: string[]; onClose: () => void }) {
  const { t } = useT();
  const heading = "px-4 text-sm font-semibold text-muted-foreground";
  return (
    <div className="mx-auto grid max-w-7xl gap-5 px-4 py-4 sm:grid-cols-2">
      {more.length > 0 && (
        <div className="space-y-4">
          <div className="lg:hidden">
            <p className={heading}>{t("mainPages")}</p>
            <NavLinks pages={main} label="mainPages" className="grid" onOpen={onClose} />
          </div>
          <div>
            <p className={heading}>{t("more")}</p>
            <NavLinks pages={more} label="more" className="grid" onOpen={onClose} />
          </div>
        </div>
      )}
      <div className="space-y-4 px-4">
        <div className="space-y-2">
          <p className="text-sm font-semibold text-muted-foreground">{t("uiLanguage")}</p>
          <div className="w-fit">
            <LangSwitch />
          </div>
        </div>
        <AccountMenu />
      </div>
    </div>
  );
}

/** One bar that stays at the top of every page, so that Help and Hide are always within reach. */
export function SiteHeader() {
  const { user } = useAuth();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useId();
  const close = () => setOpen(false);
  useOnHide(close);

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
      <div className="mx-auto flex max-w-7xl items-center gap-1.5 px-4 py-1.5 sm:gap-3">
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
          <span className="hidden font-display text-lg sm:block">Kinga Binti</span>
        </Link>
        {main.length > 0 && (
          <NavLinks pages={main} label="mainPages" className="hidden lg:flex" onOpen={close} />
        )}
        <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
          <HelpButton />
          {user ? (
            <>
              <HideButton />
              <button
                ref={button}
                type="button"
                aria-expanded={open}
                aria-controls={panel}
                onClick={() => setOpen(!open)}
                className="rounded-full border bg-card px-3 text-sm font-semibold sm:px-5"
              >
                {t(open ? "close" : "menu")}
              </button>
            </>
          ) : (
            <LangSwitch />
          )}
        </div>
      </div>
      {user && (
        <div id={panel} hidden={!open} className="max-h-[80dvh] overflow-y-auto border-t">
          {open && <Menu main={main} more={more} onClose={close} />}
        </div>
      )}
      <StatusStrip />
    </header>
  );
}

/** Unchecked translations must not look like checked ones. */
export function MaaNotice() {
  const { lang, t } = useT();
  if (lang !== "maa") return null;
  return (
    <p role="note" className="mb-6 rounded-xl border border-warning px-4 py-3 text-sm">
      {t("maaNotice")}
    </p>
  );
}
