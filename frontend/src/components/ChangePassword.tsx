"use client";

import { useState } from "react";
import { FormError, PasswordField, submitClass } from "@/components/form-fields";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { PASSWORD_MIN_CHARS } from "@/shared/auth";
import { errorMessage } from "@/shared/http";

export function ChangePassword({ onDone }: { onDone?: () => void }) {
  const { changePassword } = useAuth();
  const { t } = useT();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next !== repeat) return setError(t("passwordsDiffer"));
    setError("");
    setBusy(true);
    try {
      await changePassword(current, next);
      onDone?.();
    } catch (err) {
      setError(errorMessage(err, t("passwordNotChanged")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <PasswordField
        label={t("currentPassword")}
        value={current}
        onChange={setCurrent}
        autoComplete="current-password"
      />
      <PasswordField
        label={t("newPassword", { n: PASSWORD_MIN_CHARS })}
        value={next}
        onChange={setNext}
        autoComplete="new-password"
        minLength={PASSWORD_MIN_CHARS}
      />
      <PasswordField
        label={t("repeatPassword")}
        value={repeat}
        onChange={setRepeat}
        autoComplete="new-password"
      />
      <FormError>{error}</FormError>
      <button type="submit" disabled={busy} className={submitClass}>
        {busy ? t("saving") : t("changePassword")}
      </button>
      <p className="text-xs text-muted-foreground">{t("logsOutOthers")}</p>
    </form>
  );
}
