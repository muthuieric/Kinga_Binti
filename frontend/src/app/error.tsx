"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useT } from "@/lib/i18n";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useT();
  useEffect(() => console.error(error), [error]);
  return (
    <div className="card-soft mx-auto max-w-md p-6 sm:mt-10 sm:p-8 text-center">
      <h1 className="type-section">{t("pageBroken")}</h1>
      <p className="mt-2 text-muted-foreground">{t("pageBrokenHint")}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button onClick={reset} className="btn btn-primary">
          {t("tryAgain")}
        </button>
        <Link href="/" className="btn btn-secondary">
          {t("goHome")}
        </Link>
      </div>
    </div>
  );
}
