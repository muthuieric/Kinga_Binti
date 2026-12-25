"use client";

import Link from "next/link";
import { useState } from "react";
import { fieldClass } from "@/components/form-fields";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { outbox, useOutbox } from "@/lib/outbox";
import { unlock } from "@/lib/outbox-store";
import { explain, localize } from "@/shared/errors";

const button =
  "rounded-full border bg-card px-5 text-sm font-medium hover:bg-muted disabled:opacity-50";
const sendNow = () => void outbox.sync({ retryRefused: true });

/** In the header of every page, while something is waiting. */
export function PendingBadge() {
  const { t } = useT();
  const { entries, sending, locked } = useOutbox();
  if (!entries.length) return null;
  return (
    <span className="flex items-center gap-4 text-sm">
      <Link
        href="/capture"
        className="flex min-h-12 items-center whitespace-nowrap font-semibold underline"
      >
        {entries.length} {t("queued")}
      </Link>
      {!locked && (
        <button onClick={sendNow} disabled={sending} className="underline disabled:opacity-50">
          {sending ? t("sending") : t("sendNow")}
        </button>
      )}
    </span>
  );
}

function UnlockForm() {
  const { t } = useT();
  const { user } = useAuth();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await unlock(user!.id, password);
      sendNow();
    } catch (err) {
      setError(explain(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm">{t("outboxLocked")}</p>
      <div className="flex flex-wrap gap-2">
        <input
          type="password"
          autoComplete="current-password"
          aria-label={t("password")}
          placeholder={t("password")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={`${fieldClass} sm:w-72`}
        />
        <button disabled={busy || !password} className={`${button} whitespace-nowrap`}>
          {t("unlockAndSend")}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

/** Narratives that wait in this browser. Shows no text, because anyone may be looking. */
export function OutboxPanel() {
  const { t } = useT();
  const { entries, sending, locked, message } = useOutbox();
  const [deleting, setDeleting] = useState<string>();
  if (!entries.length && !message) return null;
  return (
    <section aria-label={t("outboxTitle")} className="card-soft mb-6 space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl">
          {t("outboxTitle")}: {entries.length}
        </h2>
        {entries.length > 0 && !locked && (
          <button onClick={sendNow} disabled={sending} className={button}>
            {sending ? t("sending") : t("sendNow")}
          </button>
        )}
      </div>
      {entries.length > 0 && <p className="text-sm text-muted-foreground">{t("outboxHint")}</p>}
      {message && (
        <p role="status" className="text-sm text-destructive">
          {localize(t, message)}
        </p>
      )}
      {locked && <UnlockForm />}
      <ul className="divide-y">
        {entries.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
            <span>
              {t("recordedAt")} {new Date(e.queued_at).toLocaleString()}
              {e.problem && (
                <span className="block text-destructive">
                  {t("notAccepted")} {localize(t, e.problem)}
                </span>
              )}
            </span>
            {deleting === e.id ? (
              <span className="flex flex-wrap items-center gap-2">
                <span className="max-w-sm text-sm">{t("deleteWarning")}</span>
                <button
                  onClick={() => void outbox.discard(e.id)}
                  className={`${button} border-destructive text-destructive`}
                >
                  {t("deleteForGood")}
                </button>
                <button onClick={() => setDeleting(undefined)} className={button}>
                  {t("cancel")}
                </button>
              </span>
            ) : (
              <button onClick={() => setDeleting(e.id)} disabled={sending} className={button}>
                {t("delete")}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
