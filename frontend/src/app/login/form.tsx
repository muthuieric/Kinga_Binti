"use client";

import { useEffect, useState } from "react";
import { Field, FormError, PasswordField, fieldClass, submitClass } from "@/components/form-fields";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { nextPage, openPage } from "@/lib/pages";
import { errorMessage } from "@/shared/http";

export function LoginForm() {
  const { user, error: serverError, login } = useAuth();
  const { t } = useT();
  // Before that, the browser would send the form itself, without these scripts.
  const ready = user !== undefined || !!serverError;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // After the login, and for anyone who opens this page while logged in.
  useEffect(() => {
    if (user) openPage(nextPage(window.location.search, user.role));
  }, [user]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(errorMessage(err, t("loginFailed")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-4">
      <Field label={t("email")}>
        <input
          aria-label={t("email")}
          type="email"
          required
          autoComplete="username"
          className={fieldClass}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      <PasswordField
        label={t("password")}
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
      />
      <FormError>{error}</FormError>
      <button type="submit" disabled={busy || !ready} className={submitClass}>
        {busy ? t("loggingIn") : t("login")}
      </button>
    </form>
  );
}
