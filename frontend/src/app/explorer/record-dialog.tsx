import * as Dialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FormError } from "@/components/form-fields";
import { HideButton } from "@/components/HideButton";
import { RevealButton } from "@/components/StoryText";
import { api } from "@/lib/api";
import { useAuth, useCan } from "@/lib/auth";
import { optionLabel, useT } from "@/lib/i18n";
import { useOnHide, useReveal } from "@/lib/privacy";
import { guessShown } from "@/shared/auth";
import { explain } from "@/shared/errors";
import { kenyanDay, pseudonym, toPercent, stanceKey } from "@/shared/domain";
import type { NarrativeRecord } from "@/shared/types";

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

/** Deletes the narrative after a second click. */
function Withdraw({ id, onWithdrawn }: { id: string; onWithdrawn: () => void }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<"idle" | "confirm" | "busy">("idle");
  const [error, setError] = useState("");

  const withdraw = async () => {
    setError("");
    setStep("busy");
    try {
      const { status } = await api.withdrawConsent(id);
      if (status !== "revoked") throw new Error(t("notConfirmed"));
      // The withdrawn text must not stay in memory for any page.
      queryClient.removeQueries({ type: "inactive" });
      void queryClient.resetQueries();
      onWithdrawn();
    } catch (e) {
      setError(`${t("withdrawFailed")} ${explain(t, e)}`);
      setStep("idle");
    }
  };

  return (
    <div className="space-y-3 border-t pt-4">
      <FormError>{error}</FormError>
      {step === "confirm" && <p>{t("withdrawConfirm")}</p>}
      <button
        disabled={step === "busy"}
        onClick={step === "idle" ? () => setStep("confirm") : withdraw}
        className="min-h-12 rounded-full border border-destructive/40 px-5 text-sm text-destructive disabled:opacity-50"
      >
        {step === "busy" ? t("withdrawing") : step === "confirm" ? t("withdrawYes") : t("withdraw")}
      </button>
    </div>
  );
}

export function RecordDialog({
  record: r,
  onClose,
  onWithdrawn,
}: {
  record: NarrativeRecord;
  onClose: () => void;
  onWithdrawn: () => void;
}) {
  const { t } = useT();
  const mayWithdraw = useCan("withdrawConsent");
  const maySeeAnalysis = useCan("seeAnalysis");
  const maySeeGuess = guessShown(useAuth().user?.role, r.review_status);
  const [shown, setShown] = useReveal();
  useOnHide(onClose);
  // The button that opened the dialog gets the focus back.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const details: [string, string][] = [
    [t("language"), optionLabel(t, r.language)],
    [t("subCounty"), r.sub_county],
    [t("ageBand"), optionLabel(t, r.age_band)],
    [t("gender"), optionLabel(t, r.gender)],
    [t("sourceOrg"), r.source_org],
    [t("dateCollected"), kenyanDay(r.date_collected)],
    [t("origin"), t(`origin_${r.origin}`)],
    [t("consent"), t(`consent_${r.consent_status}`)],
    [t(r.review_label ? "reviewRecorded" : "groundTruth"), optionLabel(t, r.label)],
  ];
  if (maySeeAnalysis) {
    details.push([t("reviewStatus"), t(`state_${r.review_status ?? "waiting"}`)]);
    if (r.review_label && r.review_stance)
      details.push(
        [t("reviewAnswer"), optionLabel(t, r.review_label)],
        [t("reviewStance"), t(`stance_${r.review_stance}`)],
      );
    details.push([
      t("prediction"),
      maySeeGuess ? optionLabel(t, r.prediction_label ?? "—") : t("guessAfterReview"),
    ]);
  }
  return (
    // Radix keeps the focus inside, and closes on Escape or a click outside.
    <Dialog.Root open onOpenChange={onClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
          <Dialog.Content
            aria-modal="true"
            aria-describedby={undefined}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              opener?.focus();
            }}
            className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-2xl bg-card p-6"
          >
            <div className="mb-4 flex flex-wrap items-center gap-2 justify-between">
              <Dialog.Title className="font-display text-xl">{t("recordDetails")}</Dialog.Title>
              <div className="flex gap-2">
                {/* The page's own button cannot be reached while the dialog is open. */}
                <HideButton />
                <Dialog.Close className="min-h-12 rounded-full border px-4 text-sm">
                  {t("close")}
                </Dialog.Close>
              </div>
            </div>
            <div className="space-y-3 text-sm">
              <div className="grid gap-3 min-[400px]:grid-cols-2">
                <Section label={t("pseudonym")}>
                  <p className="font-mono">{pseudonym(r.narrative_id)}</p>
                </Section>
                {details.map(([label, value]) => (
                  <Section key={label} label={label}>
                    <p>{value}</p>
                  </Section>
                ))}
              </div>
              <Section label={t("narrative")}>
                <div className="mt-1 space-y-2">
                  {shown && (
                    <p className="rounded-xl bg-muted p-3 break-words whitespace-pre-wrap">
                      {r.narrative}
                    </p>
                  )}
                  <RevealButton shown={shown} onChange={setShown} />
                </div>
              </Section>
              {/* These repeat the narrator's words. */}
              {shown && maySeeGuess && !!r.detected_markers?.length && (
                <Section label={t("detectedMarkers")}>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {r.detected_markers.map((m, i) => (
                      <span key={i} className="rounded-full border px-3 py-1 text-xs">
                        <b>{m.term}</b> · {m.meaning}
                      </span>
                    ))}
                  </div>
                </Section>
              )}
              {shown && maySeeGuess && r.cultural_context_notes && (
                <Section label={t("contextNotes")}>
                  <p className="mt-1 rounded-xl bg-muted p-3 text-sm">{r.cultural_context_notes}</p>
                </Section>
              )}
              <details>
                <summary className="flex min-h-12 cursor-pointer items-center font-medium">
                  {t("technical")}
                </summary>
                <div className="space-y-3">
                  <Section label={t("fullId")}>
                    <p className="font-mono break-all">{r.narrative_id}</p>
                  </Section>
                  {maySeeGuess && (
                    <>
                      <Section label={t("guessScore")}>
                        <p>{toPercent(r.prediction_score)}%</p>
                      </Section>
                      <Section label={t("stance")}>
                        <p>{r.discourse_stance ? t(stanceKey(r.discourse_stance)) : "—"}</p>
                      </Section>
                    </>
                  )}
                </div>
              </details>
              {mayWithdraw && <Withdraw id={r.narrative_id} onWithdrawn={onWithdrawn} />}
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
