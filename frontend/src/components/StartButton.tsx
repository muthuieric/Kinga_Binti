"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { LOGIN_PAGE, startPage } from "@/lib/pages";

/** The one button of the public home page: to the login, or on to work for whoever is logged in. */
export function StartButton() {
  const { user } = useAuth();
  const { t } = useT();
  return (
    <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
      <Link
        href={user ? startPage(user.role) : LOGIN_PAGE}
        className="btn bg-accent px-8 text-base text-accent-foreground hover:brightness-105"
      >
        {user ? t("openApp") : t("login")}
      </Link>
      {!user && <span className="text-sm">{t("homeLoginHint")}</span>}
    </div>
  );
}
