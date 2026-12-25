"use client";

import { CatBadge } from "@/components/CatBadge";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { guessShown } from "@/shared/auth";
import { toCategory } from "@/shared/domain";
import type { NarrativeRecord } from "@/shared/types";

/** The app's guess about a story, or that this user has to wait for a review. */
export function Guess({ of: r }: { of: NarrativeRecord }) {
  const { t } = useT();
  const { user } = useAuth();
  return guessShown(user?.role, r.review_status) ? (
    <CatBadge c={toCategory(r.prediction_label)} />
  ) : (
    <span className="text-muted-foreground">{t("guessAfterReview")}</span>
  );
}
