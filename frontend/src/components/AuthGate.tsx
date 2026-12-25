"use client";

import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { localize } from "@/shared/errors";
import { canOpen, isPublic } from "@/lib/pages";
import { ChangePassword } from "./ChangePassword";

const box = "card-soft mx-auto mt-10 max-w-md p-8";

/** Shows a page only to users who may see it. The API enforces the same rules. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, error, retry } = useAuth();
  const pathname = usePathname();
  const { t } = useT();

  if (isPublic(pathname)) return children;
  if (user?.must_change_password) {
    return (
      <div className={box}>
        <h1 className="font-display text-2xl">{t("choosePassword")}</h1>
        <p className="mt-2 mb-6 text-sm text-muted-foreground">{t("choosePasswordHint")}</p>
        <ChangePassword />
      </div>
    );
  }
  if (user && canOpen(user.role, pathname)) return children;
  if (user) {
    return (
      <div role="alert" className={box}>
        <h1 className="font-display text-2xl">{t("notAllowed")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("notAllowedHint", { role: t(`role_${user.role}`) })}
        </p>
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className={box}>
        <h1 className="font-display text-2xl">{t("loginUnknown")}</h1>
        <p className="mt-2 mb-4 text-sm text-muted-foreground">{localize(t, error)}</p>
        <button onClick={retry} className="rounded-full border px-6">
          {t("tryAgain")}
        </button>
      </div>
    );
  }
  return (
    <p role="status" className="py-16 text-center text-sm text-muted-foreground">
      {t("loading")}
    </p>
  );
}
