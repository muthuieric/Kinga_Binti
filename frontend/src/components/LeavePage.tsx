"use client";

import { useT } from "@/lib/i18n";

export const ELSEWHERE = "https://www.google.com/";

/** For someone who should not be seen reading this. Always in reach, at the bottom of the screen. */
export function LeavePage() {
  const { t } = useT();
  return (
    <a
      data-leave
      href={ELSEWHERE}
      rel="noreferrer"
      onClick={(e) => {
        e.preventDefault();
        // The other site can take a while on a slow connection.
        document.body.hidden = true;
        // Instead of a normal link, so that Back does not return here.
        window.location.replace(ELSEWHERE);
      }}
      className="btn fixed right-4 bottom-4 z-30 bg-ink px-6 text-ink-foreground shadow-lift"
    >
      {t("leavePage")}
    </a>
  );
}
