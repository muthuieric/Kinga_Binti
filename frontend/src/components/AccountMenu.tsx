"use client";

import { useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { explain } from "@/shared/errors";
import { FormError } from "./form-fields";
import { ChangePassword } from "./ChangePassword";

const item = "btn btn-secondary";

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
          className="sheet m-auto w-[calc(100%-2rem)] max-w-md p-5 backdrop:bg-black/60 sm:p-6"
        >
          <div className="mb-5 flex items-center justify-between gap-3">
            <p className="type-section">{t("changePassword")}</p>
            <button onClick={() => dialog.current?.close()} className="btn btn-secondary">
              {t("close")}
            </button>
          </div>
          <ChangePassword key={opened} onDone={() => dialog.current?.close()} />
        </dialog>
      )}
    </div>
  );
}
