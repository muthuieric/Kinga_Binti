"use client";

import { useState } from "react";
import { FormError, PasswordField, submitClass } from "@/components/form-fields";
import { useAuth } from "@/lib/auth";
import { PASSWORD_MIN_CHARS } from "@/shared/auth";
import { errorMessage } from "@/shared/http";

export function ChangePassword({ onDone }: { onDone?: () => void }) {
  const { changePassword } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next !== repeat) return setError("The new passwords differ.");
    setError("");
    setBusy(true);
    try {
      await changePassword(current, next);
      onDone?.();
    } catch (err) {
      setError(errorMessage(err, "The password was not changed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <PasswordField
        label="Current password"
        value={current}
        onChange={setCurrent}
        autoComplete="current-password"
      />
      <PasswordField
        label={`New password (at least ${PASSWORD_MIN_CHARS} characters)`}
        value={next}
        onChange={setNext}
        autoComplete="new-password"
        minLength={PASSWORD_MIN_CHARS}
      />
      <PasswordField
        label="Repeat the new password"
        value={repeat}
        onChange={setRepeat}
        autoComplete="new-password"
      />
      <FormError>{error}</FormError>
      <button type="submit" disabled={busy} className={submitClass}>
        {busy ? "Saving…" : "Change password"}
      </button>
      <p className="text-xs text-muted-foreground">This logs you out on your other devices.</p>
    </form>
  );
}
