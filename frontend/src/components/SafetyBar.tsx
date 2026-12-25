"use client";

import { EyeOff } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { useHide } from "@/lib/privacy";
import { HelpButton } from "./HelpButton";

export function HideButton() {
  const { t } = useT();
  const hide = useHide();
  return (
    <button
      type="button"
      onClick={hide}
      className="inline-flex min-h-12 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground"
    >
      <EyeOff aria-hidden className="h-5 w-5" />
      {t("hide")}
    </button>
  );
}

/** Stays at the top of every page, however far it is scrolled. */
export function SafetyBar() {
  const { user } = useAuth();
  return (
    <div className="sticky top-0 z-40 border-b bg-background">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-1.5 2xl:max-w-[96rem]">
        <HelpButton />
        {user && <HideButton />}
      </div>
    </div>
  );
}
