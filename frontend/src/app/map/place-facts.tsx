"use client";

import { useT } from "@/lib/i18n";
import { MIN_REVIEWED } from "@/shared/domain";
import type { SubCountySignals } from "@/shared/types";

/** Plain numbers. There is no risk level: the stories cannot tell how common a practice is. */
export function PlaceFacts({
  name,
  signals: s,
}: {
  name: string;
  signals: SubCountySignals | undefined;
}) {
  const { t } = useT();
  if (!s?.total)
    return (
      <>
        <h3 className="type-card">{name}</h3>
        <p className="type-meta mt-1">{t("sigNone")}</p>
      </>
    );
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="type-card">{name}</h3>
        <p className="type-meta tabular-nums">{t("nStories", { n: s.total })}</p>
      </div>
      <dl className="mt-3 divide-y">
        {(
          [
            ["sigHarm", s.harm],
            ["sigSupport", s.support],
            ["sigAdvocacy", s.advocacy],
            ["sigNeutral", s.neutral],
            ["sigNeedsReview", s.needs_review],
          ] as const
        ).map(([key, count]) => (
          <div key={key} className="py-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <dt>{t(key)}</dt>
              <dd className="text-lg font-bold tabular-nums">{count}</dd>
            </div>
            {key === "sigHarm" && count > 0 && (
              <dd className="type-meta">
                {t("cat_fgm")}: {s.harm_fgm} · {t("cat_child_marriage")}: {s.harm_child_marriage}
              </dd>
            )}
          </div>
        ))}
      </dl>
      {!s.enough && (
        <p className="mt-3 rounded-xl bg-muted px-4 py-3 text-sm">
          <b>{t("sigFew")}.</b> {t("sigFewHint", { n: MIN_REVIEWED })}
        </p>
      )}
    </>
  );
}
