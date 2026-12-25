"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { useAuth } from "@/lib/auth";
import { canOpen } from "@/lib/pages";
import { useT, type Key, type UiLang } from "@/lib/i18n";

const NAV: { href: string; k: Key }[] = [
  { href: "/", k: "home" },
  { href: "/dashboard", k: "dashboard" },
  { href: "/capture", k: "capture" },
  { href: "/translate", k: "translate" },
  { href: "/review", k: "review" },
  { href: "/explorer", k: "explorer" },
  { href: "/map", k: "map" },
  { href: "/validation", k: "validation" },
  { href: "/ethics", k: "ethics" },
  { href: "/admin/users", k: "users" },
];

const UI_LANGS: UiLang[] = ["en", "sw", "maa"];

const isActive = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname.startsWith(href);

export function NavLinks({ className, linkClass }: { className: string; linkClass: string }) {
  const { t } = useT();
  const pathname = usePathname();
  const { user } = useAuth();
  if (!user || user.must_change_password) return null;
  return (
    <nav className={className}>
      {NAV.filter((n) => canOpen(user.role, n.href)).map((n) => (
        <Link
          key={n.href}
          href={n.href}
          className={
            "whitespace-nowrap rounded-full px-3 text-sm text-muted-foreground " +
            linkClass +
            (isActive(pathname, n.href) ? " !bg-ink !text-ink-foreground" : "")
          }
        >
          {t(n.k)}
        </Link>
      ))}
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

export function OnlineBadge() {
  const { t } = useT();
  const { offline } = useAuth();
  const connected = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  // The browser may have a network while our server cannot be reached.
  const online = connected && !offline;
  return (
    <span
      // Dark on light or light on dark, to be readable in the sun. The dot only repeats the text.
      className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs ${online ? "text-foreground" : "border-ink bg-ink font-semibold text-ink-foreground"}`}
    >
      <span className={`h-2 w-2 rounded-full ${online ? "bg-success" : "bg-warning"}`} />
      {online ? t("online") : t("offline")}
    </span>
  );
}

export function LangSwitch() {
  const { lang, setLang } = useT();
  return (
    <div className="flex rounded-full border p-0.5 text-xs">
      {UI_LANGS.map((l) => (
        <button
          key={l}
          onClick={() => setLang(l)}
          className={`rounded-full px-2.5 py-1 uppercase ${lang === l ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
        >
          {l}
        </button>
      ))}
    </div>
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
