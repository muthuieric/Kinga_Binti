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
    <div className="card-soft mx-auto my-16 max-w-md p-8 text-center">
      <h1 className="text-2xl">{t("pageBroken")}</h1>
      <p className="mt-2 text-muted-foreground">{t("pageBrokenHint")}</p>
      <div className="mt-6 flex justify-center gap-2">
        <button
          onClick={reset}
          className="rounded-full bg-primary px-6 font-semibold text-primary-foreground"
        >
          {t("tryAgain")}
        </button>
        <Link href="/" className="inline-flex min-h-12 items-center rounded-full border px-6">
          {t("goHome")}
        </Link>
      </div>
    </div>
  );
}
