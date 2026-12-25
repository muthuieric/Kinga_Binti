import { useState } from "react";
import { FormError, PasswordField } from "@/components/form-fields";
import { useT } from "@/lib/i18n";
import { drafts } from "@/lib/outbox";
import { unlock } from "@/lib/outbox-store";
import type { Draft } from "@/shared/draft";
import { errorMessage } from "@/shared/http";
import { OutboxLocked } from "@/shared/outbox";
import { primaryButton, secondaryButton } from "./step-frame";

/** Shows no text of the draft, because anyone may be looking. */
export function DraftPrompt({
  userId,
  savedAt,
  onResume,
  onDelete,
}: {
  userId: string;
  savedAt: string;
  onResume: (draft: Draft) => void;
  onDelete: () => Promise<void>;
}) {
  const { t } = useT();
  const [state, setState] = useState<"idle" | "busy" | "locked" | "deleting">("idle");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const attempt = async (before?: () => Promise<void>) => {
    setError("");
    const previous = state;
    setState("busy");
    try {
      await before?.();
      onResume(await drafts.read(userId));
    } catch (e) {
      const locked = e instanceof OutboxLocked || previous === "locked";
      if (!(e instanceof OutboxLocked))
        setError(t("draftUnreadable", { reason: errorMessage(e, "") }));
      setState(locked ? "locked" : "idle");
    }
  };

  return (
    <section
      aria-labelledby="draft"
      className="card-soft mx-auto max-w-2xl space-y-4 border-2 border-warning p-4 sm:p-6"
    >
      <h2 id="draft" className="text-2xl">
        {t("draftTitle")}
      </h2>
      <p>{t("draftFrom", { time: new Date(savedAt).toLocaleString() })}</p>
      <FormError>{error}</FormError>
      {state === "deleting" ? (
        <>
          <p className="font-medium">{t("draftDeleteSure")}</p>
          <button
            type="button"
            onClick={() =>
              void onDelete().catch((e) => {
                setError(errorMessage(e, ""));
                setState("idle");
              })
            }
            className={`${secondaryButton} border-destructive text-destructive`}
          >
            {t("withdrawYes")}
          </button>
          <button type="button" onClick={() => setState("idle")} className={secondaryButton}>
            {t("cancel")}
          </button>
        </>
      ) : (
        <>
          {state === "locked" ? (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void attempt(() => unlock(userId, password));
              }}
            >
              <p>{t("draftPassword")}</p>
              <PasswordField
                label={t("password")}
                autoComplete="current-password"
                value={password}
                onChange={setPassword}
              />
              <button disabled={!password} className={primaryButton}>
                {t("draftResume")}
              </button>
            </form>
          ) : (
            <button
              type="button"
              disabled={state === "busy"}
              onClick={() => void attempt()}
              className={primaryButton}
            >
              {t("draftResume")}
            </button>
          )}
          <button
            type="button"
            disabled={state === "busy"}
            onClick={() => setState("deleting")}
            className={secondaryButton}
          >
            {t("draftDelete")}
          </button>
        </>
      )}
    </section>
  );
}
