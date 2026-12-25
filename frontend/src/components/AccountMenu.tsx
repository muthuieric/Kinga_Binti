"use client";

import { useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { explain } from "@/shared/errors";
import { FormError } from "./form-fields";
import { ChangePassword } from "./ChangePassword";

const item = "rounded-full border bg-card px-5 text-sm font-medium hover:bg-muted";

export function AccountMenu() {
  const { user, logout } = useAuth();
  const { t } = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  // A new key empties the form each time it opens.
  const [opened, setOpened] = useState(0);
  const [error, setError] = useState("");
  if (!user) return null;

  const leave = async () => {
    setError("");
    try {
      await logout();
    } catch (e) {
      setError(`${t("stillLoggedIn")} ${explain(t, e)}`);
    }
  };

  return (
    <div className="space-y-3">
      <p>{t("loggedInAs", { name: user.full_name, role: t(`role_${user.role}`) })}</p>
      <div className="flex flex-wrap gap-2">
        {!user.must_change_password && (
          <button
            type="button"
            className={item}
            onClick={() => {
              setOpened((n) => n + 1);
              dialog.current?.showModal();
            }}
          >
            {t("changePassword")}
          </button>
        )}
        <button type="button" className={item} onClick={leave}>
          {t("logout")}
        </button>
      </div>
      <FormError>{error}</FormError>
      {!user.must_change_password && (
        <dialog
          ref={dialog}
          aria-label={t("changePassword")}
          className="m-auto w-full max-w-md rounded-2xl bg-card p-6 text-foreground backdrop:bg-black/50"
        >
          <div className="mb-4 flex items-center justify-between">
            <p className="font-display text-xl">{t("changePassword")}</p>
            <button
              onClick={() => dialog.current?.close()}
              className="rounded-full border px-5 text-sm"
            >
              {t("close")}
            </button>
          </div>
          <ChangePassword key={opened} onDone={() => dialog.current?.close()} />
        </dialog>
      )}
    </div>
  );
}
