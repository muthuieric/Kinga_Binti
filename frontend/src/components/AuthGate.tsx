"use client";

import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { localize } from "@/shared/errors";
import { canOpen, isPublic } from "@/lib/pages";
import { Skeleton } from "./ui/skeleton";
import { ChangePassword } from "./ChangePassword";

const box = "card-soft mx-auto max-w-md p-6 sm:mt-10 sm:p-8";

/** Shows a page only to users who may see it. The API enforces the same rules. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, error, retry } = useAuth();
  const pathname = usePathname();
  const { t } = useT();

  if (isPublic(pathname)) return children;
  if (user?.must_change_password) {
    return (
      <div className={box}>
        <h1 className="type-section">{t("choosePassword")}</h1>
        <p className="mt-2 mb-6 text-muted-foreground">{t("choosePasswordHint")}</p>
        <ChangePassword />
      </div>
    );
  }
  if (user && canOpen(user.role, pathname)) return children;
  if (user) {
    return (
      <div role="alert" className={box}>
        <h1 className="type-section">{t("notAllowed")}</h1>
        <p className="mt-2 text-muted-foreground">
          {t("notAllowedHint", { role: t(`role_${user.role}`) })}
        </p>
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className={box}>
        <h1 className="type-section">{t("loginUnknown")}</h1>
        <p className="mt-2 mb-4 text-muted-foreground">{localize(t, error)}</p>
        <button onClick={retry} className="btn btn-secondary">
          {t("tryAgain")}
        </button>
      </div>
    );
  }
  return (
    <div role="status">
      <span className="sr-only">{t("loading")}</span>
      <Skeleton className="h-10 w-80 max-w-full" />
      <Skeleton className="mt-4 h-5 w-xl max-w-full" />
      <Skeleton className="mt-10 h-72 rounded-2xl" />
    </div>
  );
}
