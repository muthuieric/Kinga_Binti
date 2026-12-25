"use client";

import { EyeOff } from "lucide-react";
import { useT } from "@/lib/i18n";
import { useHide } from "@/lib/privacy";

export function HideButton() {
  const { t } = useT();
  const hide = useHide();
  return (
    <button
      type="button"
      onClick={hide}
      className="inline-flex items-center gap-2 rounded-full bg-ink px-3.5 text-sm font-semibold text-ink-foreground sm:px-5"
    >
      <EyeOff aria-hidden className="hidden h-5 w-5 sm:block" />
      {t("hide")}
    </button>
  );
}
