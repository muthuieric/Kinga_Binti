"use client";

import { Hospital } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { LOGIN_PAGE, startPage } from "@/lib/pages";

/** To the login, or on to work for whoever is logged in. */
export function StartButton() {
  const { user } = useAuth();
  const { t } = useT();
  return (
    <Link href={user ? startPage(user.role) : LOGIN_PAGE} className="btn btn-secondary px-6">
      <Hospital aria-hidden className="h-5 w-5" />
      {user ? t("openApp") : t("homeWorkers")}
    </Link>
  );
}
